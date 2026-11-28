"""Fine-tune GPT-SoVITS v2Pro with previously prepared TimbreDeck features."""

import argparse
from contextlib import contextmanager
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

from prepare_gpt_dataset import TRAIN_VARIANTS, sha256_file, training_variant


# Import the pinned entry point as a module. Embedded Windows Python does
# not put the script's folder on sys.path, and S2 multiprocessing needs
# its target to live in an importable module rather than a -c __main__.
TRAIN_LAUNCHER = """\
import importlib, json, os, sys, types
script, engine, *args = sys.argv[1:]
gpt = os.path.join(engine, "GPT_SoVITS")
sys.path[:0] = [gpt, engine, os.path.join(gpt, "eres2net")]
sys.dont_write_bytecode = True
sys.argv = [script, *args]
if os.environ.get("version", "").startswith("v5"):
    from tools.portable_runtime import activate
    activate()
    ext = os.environ.get("TD_V5_TRAIN_SUPPORT") or os.path.join(engine, "runtime", "training-support")
    if os.path.isdir(ext):
        sys.path.append(ext)
stage = os.path.splitext(os.path.basename(script))[0]
module = importlib.import_module(stage)
v5 = os.environ.get("version", "").startswith("v5")
if v5 and sys.platform == "win32":
    from torch.utils.data import DataLoader
    def local_loader(*args, **kwargs):
        # Keep this portable one-GPU worker self-contained on Windows.
        kwargs.update(num_workers=0, persistent_workers=False)
        kwargs.pop("prefetch_factor", None)
        return DataLoader(*args, **kwargs)
    if stage == "s1_train":
        from AR.data import data_module
        from functools import partial
        data_module.DistributedBucketSampler = partial(data_module.DistributedBucketSampler, num_replicas=1, rank=0)
        data_module.DataLoader = local_loader
    else:
        module.DataLoader = local_loader
if hasattr(module, "main"):
    if stage == "s1_train":
        # S1 reads YAML upstream; our generated file is JSON. PyYAML reads
        # JSON exponential floats like 1e-05 as strings. Read it as JSON.
        def read_config(path):
            with open(path, encoding="utf-8") as f:
                return json.load(f)
        module.load_yaml_config = read_config
        if os.environ.get("version", "").startswith("v5"):
            # The V5 upstream defaults to DDP even for one card. No
            # distributed backend is needed for this single-device runner.
            trainer = module.Trainer
            def single_gpu(**kwargs):
                kwargs.update(strategy="auto", devices=1)
                return trainer(**kwargs)
            module.Trainer = single_gpu
        module.main(types.SimpleNamespace(config_file=args[1]))
    else:
        module.main()
"""


@contextmanager
def lock_run(run):
    run.parent.mkdir(parents=True, exist_ok=True)
    with (run.parent / ("." + run.name + ".lock")).open("a+b") as lock:
        if os.name == "nt":
            import msvcrt

            if not lock.tell():
                lock.write(b"\0")
                lock.flush()
            lock.seek(0)
            msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl

            fcntl.flock(lock.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        yield


def write_json(path, data):
    pending = path.with_suffix(".pending")
    pending.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    pending.replace(path)


def latest_weights(folder, suffix):
    candidates = [p for p in folder.glob("*" + suffix) if p.is_file() and p.stat().st_size]
    if not candidates:
        raise ValueError(f"no {suffix} checkpoint was exported in {folder}")
    return max(candidates, key=lambda p: (p.stat().st_mtime_ns, p.name))


def train(engine, features, run, gpu, epochs, batch, model_root=None, variant="v2Pro"):
    revision, s2_config_name, generator = training_variant(variant)
    v5 = variant.startswith("v5")
    s2_stage = "s2_train_v3_lora.py" if v5 else "s2_train.py"
    if run.is_relative_to(features) or features.is_relative_to(run) or run.is_relative_to(engine):
        raise ValueError("choose a training run folder separate from the features and the engine")
    prepared = json.loads((features / "preparation.json").read_text(encoding="utf-8"))
    if prepared.get("expected_source_revision") != revision or prepared.get("variant", "v2Pro") != variant:
        raise ValueError("features must be prepared for the selected model and pinned source")
    python = engine / "runtime" / "python.exe"
    gpt = engine / "GPT_SoVITS"
    weights = (model_root or engine) / "GPT_SoVITS/pretrained_models"
    s1_base = weights / "s1v3.ckpt"
    s2_generator = weights / generator
    s2_discriminator = weights / "v2Pro/s2Dv2Pro.pth"
    stage_files = (gpt / "s1_train.py", gpt / s2_stage)
    for path in (python, s1_base, s2_generator, *stage_files, *(() if v5 else (s2_discriminator,))):
        if not path.is_file() or not path.stat().st_size:
            raise ValueError(f"training requires {path}")
    env = dict(os.environ, PYTHONUTF8="1", PYTHONNOUSERSITE="1",
               HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", hz="25hz",
               CUDA_VISIBLE_DEVICES=gpu, _CUDA_VISIBLE_DEVICES=gpu, version=variant,
               PATH=os.pathsep.join((str(python.parent), str(engine), os.environ.get("PATH", ""))))

    def command(*args, cwd=engine, **kwargs):
        return subprocess.run([str(python), "-s", *map(str, args)], cwd=cwd, env=env, check=True, **kwargs)

    command("-c", "import torch; raise SystemExit(0 if torch.cuda.is_available() else 'CUDA unavailable in training runtime')")
    inputs = ("preparation.json", "2-name2text.txt", "6-name2semantic.tsv")
    options = dict(source_revision=revision, gpu=gpu, epochs=epochs, batch_size=batch,
                   features={name: sha256_file(features / name) for name in inputs})
    if v5:
        options.update(variant=variant, lora_rank=16)
    if model_root:
        options["model_root"] = str(model_root)
    if not run.exists():
        with tempfile.TemporaryDirectory(prefix=".gpt-train-", dir=run.parent) as temporary:
            stage = Path(temporary) / "run"
            stage.mkdir()
            shutil.copytree(features, stage / "data")
            write_json(stage / "run.json", options)
            stage.rename(run)
    if json.loads((run / "run.json").read_text(encoding="utf-8")) != options:
        raise ValueError("resume with the original GPU, options and prepared dataset")
    data = run / "data"
    if any(sha256_file(data / name) != options["features"][name] for name in inputs):
        raise ValueError("the training run's feature index changed")

    s1 = json.loads(command("-c", "import json,sys,yaml; print(json.dumps(yaml.safe_load(open(sys.argv[1], encoding='utf-8'))))",
                            gpt / "configs/s1longer-v2.yaml", capture_output=True, text=True, encoding="utf-8").stdout)
    s1.update(pretrained_s1=str(s1_base), train_semantic_path=str(data / "6-name2semantic.tsv"),
              train_phoneme_path=str(data / "2-name2text.txt"), output_dir=str(run / ("logs_s1_" + variant)))
    s1["train"].update(epochs=epochs, batch_size=batch, if_dpo=False,
                       if_save_every_weights=True, if_save_latest=True, save_every_n_epoch=1,
                       half_weights_save_dir=str(run / "s1-weights"), exp_name="timbredeck")
    config_path = run / "s1.json"
    write_json(config_path, s1)
    (run / "s1-weights").mkdir(exist_ok=True)

    s2 = json.loads((gpt / "configs" / s2_config_name).read_text(encoding="utf-8"))
    s2.update(s2_ckpt_dir=str(data), save_weight_dir=str(run / "s2-weights"),
              name="timbredeck", version=variant)
    s2["model"]["version"] = variant
    s2["data"]["exp_dir"] = str(data)
    s2["train"].update(epochs=epochs, batch_size=batch, save_every_epoch=1, gpu_numbers=gpu,
                       pretrained_s2G=str(s2_generator), pretrained_s2D="" if v5 else str(s2_discriminator),
                       if_save_every_weights=True, if_save_latest=True, lora_rank=16 if v5 else 0,
                       grad_ckpt=v5)
    write_json(run / "s2.json", s2)
    (run / "s2-weights").mkdir(exist_ok=True)
    (data / ("logs_s2_" + variant)).mkdir(exist_ok=True)

    stages = (
        ("s1", gpt / "s1_train.py", "--config_file", ".ckpt"),
        ("s2", gpt / s2_stage, "--config", ".pth"),
    )
    exports = []
    for stage, script, flag, suffix in stages:
        marker = run / (stage + "-complete.json")
        if marker.is_file():
            filename = json.loads(marker.read_text(encoding="utf-8"))["file"]
            if filename != Path(filename).name:
                raise ValueError("invalid checkpoint marker")
            checkpoint = run / (stage + "-weights") / filename
            if not checkpoint.is_file() or not checkpoint.stat().st_size:
                raise ValueError(f"missing completed checkpoint: {checkpoint}")
        else:
            print("Training stage", stage.upper(), flush=True)
            command("-c", TRAIN_LAUNCHER, script, engine, flag, run / (stage + ".json"), cwd=run)
            checkpoint = latest_weights(run / (stage + "-weights"), suffix)
            write_json(marker, {"file": checkpoint.name})
        exports.append(checkpoint)
    if v5:
        with exports[1].open("rb") as weights_file:
            if weights_file.read(2) != {"v5dev": b"07", "v5turbo": b"08"}[variant]:
                raise ValueError("SoVITS LoRA checkpoint does not match the trained V5 variant")
    write_json(run / "model.json", dict(
        engine="gpt-sovits", model=variant, source_revision=revision,
        gpt=str(exports[0].relative_to(run).as_posix()),
        sovits=str(exports[1].relative_to(run).as_posix()),
    ))
    print(run / "model.json")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("engine", type=Path, help="complete GPT-SoVITS v2Pro root")
    parser.add_argument("features", type=Path, help="output of prepare_gpt_dataset.py")
    parser.add_argument("run", type=Path, help="new training folder or earlier run to resume")
    parser.add_argument("--gpu", default="0", help="one CUDA device index")
    parser.add_argument("--epochs", type=int, default=8)
    parser.add_argument("--batch", type=int, default=2)
    parser.add_argument("--models", type=Path, help="separately installed v2Pro model pack root")
    parser.add_argument("--variant", choices=TRAIN_VARIANTS, default="v2Pro")
    args = parser.parse_args()
    if not re.fullmatch(r"[0-9]+", args.gpu) or args.epochs < 1 or args.batch < 1:
        parser.error("specify a valid CUDA device and positive training options")
    try:
        run = args.run.resolve()
        with lock_run(run):
            train(args.engine.resolve(), args.features.resolve(), run, args.gpu, args.epochs, args.batch,
                  args.models.resolve() if args.models else None, args.variant)
    except (OSError, ValueError, subprocess.CalledProcessError) as exc:
        parser.exit(1, f"{exc}\n")


if __name__ == "__main__":
    # Redirected Windows consoles can use a legacy code page. A completed
    # training run must not exit 1 merely because its result path is Chinese.
    sys.stdout.reconfigure(errors="backslashreplace")
    main()
