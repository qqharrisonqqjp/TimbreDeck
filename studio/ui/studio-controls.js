"use strict";

// Progressive enhancements for existing form inputs. The original select
// retains its value, constraints and change handler; only presentation changes.
const studioControls = (() => {
  const instances=new WeakMap();
  const ease="cubic-bezier(.21,.72,.18,1)";
  let sequence=0, active=null, closing=null, repositionFrame=0;
  const motion=()=>document.body.dataset.motion!=="reduce"&&matchMedia("(prefers-reduced-motion: no-preference)").matches;

  const glyphs={
    chevron:"m6 9 6 6 6-6", check:"m5 12 4 4L19 6", wave:"M2 12h2l2-5 3 11 3-15 3 17 3-11 2 3h2",
    mic:"M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0m-7 7v4m-4 0h8",
    layers:"m3 8 9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5",
    plus:"M12 5v14M5 12h14", file:"M6 3h8l4 4v14H6zM14 3v5h4M9 14h6m-3-3v6",
    play:"m9 5 12 7-12 7z", arrow:"M4 12h15m-6-6 6 6-6 6",
    link:"M10 13a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1m2 6a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1",
  };
  function icon(which){
    const ns="http://www.w3.org/2000/svg",s=document.createElementNS(ns,"svg"),p=document.createElementNS(ns,"path");
    s.setAttribute("viewBox","0 0 24 24");
    s.setAttribute("aria-hidden","true");
    s.setAttribute("class","td-icon");
    p.setAttribute("d",glyphs[which]);s.append(p);return s;
  }
  function runMorph(panel,anchor,reverse=false){
    if(!motion()||!panel.animate)return null;
    const from=anchor.getBoundingClientRect(), to=panel.getBoundingClientRect(), css=getComputedStyle(panel);
    if(!from.width||!to.width||!to.height)return null;
    const frames=[
      {transform:"translate("+(from.left-to.left)+"px,"+(from.top-to.top)+"px) scale("+from.width/to.width+","+from.height/to.height+")",
        borderRadius:"14px",opacity:.46,boxShadow:"0 1px 3px var(--shadow)"},
      {transform:"none",borderRadius:css.borderRadius,opacity:1,boxShadow:css.boxShadow},
    ];
    return panel.animate(reverse?frames.reverse():frames,{duration:reverse?155:238,easing:ease,fill:reverse?"forwards":"none"});
  }
  function enhance(root){
    for(const native of root.querySelectorAll("select:not([data-native-only])"))upgrade(native);
  }
  function upgrade(native){
    if(instances.has(native)||(native.closest("dialog")&&typeof HTMLElement.prototype.showPopover!=="function"))return;
    const id="td-choice-"+ ++sequence;
    const caption=native.getAttribute("aria-label")||native.closest("label")?.querySelector(":scope > span:first-child")?.textContent?.trim()||
      native.getAttribute("title")||"選擇";
    const value=el("span",{className:"td-choice-value",id:id+"-value"});
    const trigger=el("button",{id:native.id?native.id+"-trigger":id+"-trigger",type:"button",role:"combobox",
      className:"td-choice-button","aria-label":caption,"aria-describedby":[value.id,native.getAttribute("aria-describedby")].filter(Boolean).join(" "),"aria-haspopup":"listbox",
      "aria-expanded":"false","aria-controls":id+"-list"},value,icon("chevron"));
    const wrap=box("td-choice",trigger);
    native.before(wrap);
    wrap.append(native);
    native.hidden=true;native.tabIndex=-1;
    const entry={id,native,wrap,trigger,value,caption};
    instances.set(native,entry);
    trigger.addEventListener("click",()=>{if(active?.entry===entry)dismiss();else open(entry)});
    trigger.addEventListener("keydown",e=>keys(e,entry));
    trigger.addEventListener("blur",()=>{if(active?.entry===entry)dismiss()});
    native.addEventListener("change",()=>sync(native));
    new MutationObserver(()=>sync(native)).observe(native,{attributes:true,childList:true,attributeFilter:["disabled","title"]});
    sync(native);
  }
  function sync(native){
    const entry=instances.get(native);
    if(!entry)return;
    const option=native.selectedOptions[0];
    entry.value.textContent=option?.label||"請選擇";
    entry.trigger.disabled=native.disabled;
    entry.trigger.title=native.title||option?.title||option?.label||"";
    if(active?.entry===entry){
      const options=Array.from(native.options);
      if(native.matches(":disabled")||options.length!==active.options.length||options.some((o,i)=>o!==active.options[i]))dismiss(true);
    }
  }
  function focus(id,options={preventScroll:true}){
    const node=$(id);
    (instances.get(node)?.trigger||node)?.focus(options);
  }
  function open(entry,target=null){
    if(entry.native.matches(":disabled"))return;
    if(active?.entry===entry)return;
    if(active)dismiss(true);
    closing?.remove();closing=null;
    const options=Array.from(entry.native.options);
    const enabled=i=>!!options[i]&&!options[i].disabled&&!options[i].parentElement?.disabled;
    if(!options.some((_,i)=>enabled(i)))return;
    const list=el("div",{className:"td-choice-list",id:entry.id+"-list",role:"listbox","aria-label":entry.caption});
    const selected=entry.native.selectedIndex;
    const rowNodes=options.map((opt,i)=>{
      const row=el("div",{className:"td-choice-option",id:list.id+"-"+i,role:"option",
        "aria-selected":String(i===selected),"aria-disabled":String(!enabled(i)),title:opt.title},
      el("span",{},opt.label),...(i===selected?[icon("check")]:[]));
      row.addEventListener("pointerdown",e=>e.preventDefault());
      row.addEventListener("pointermove",e=>{if(e.pointerType!=="touch"&&enabled(i))highlight(i,false)});
      row.addEventListener("click",()=>{if(enabled(i))commit(i)});
      return row;
    });
    list.append(...rowNodes);
    const modal=entry.trigger.closest("dialog[open]");
    if(modal){list.setAttribute("popover","manual");modal.append(list);list.showPopover()}
    else document.body.append(list);
    active={entry,list,options,enabled,rowNodes,index:-1,typed:"",typedAt:0,anim:null};
    entry.trigger.setAttribute("aria-expanded","true");
    place();
    const index=target==="first"?options.findIndex((_,i)=>enabled(i)):target==="last"?options.findLastIndex((_,i)=>enabled(i)):
      enabled(selected)?selected:options.findIndex((_,i)=>enabled(i));
    highlight(index,true);
    active.anim=runMorph(list,entry.trigger);
  }
  function place(){
    if(!active)return;
    const {entry,list}=active,a=entry.trigger.getBoundingClientRect(), gutter=10,gap=6;
    if(!entry.trigger.isConnected||!a.width||a.bottom<0||a.top>=innerHeight){dismiss(true);return}
    const width=Math.min(innerWidth-2*gutter,Math.max(a.width,180));
    const down=innerHeight-gutter-a.bottom-gap,up=a.top-gutter-gap;
    const want=Math.min(list.scrollHeight+2,295);
    const below=down>=want||down>=up;
    const max=Math.max(40,Math.min(295,below?down:up));
    const left=Math.max(gutter,Math.min(a.right-width,innerWidth-gutter-width));
    list.style.width=width+"px";list.style.maxHeight=max+"px";list.style.left=left+"px";
    list.style.top=Math.max(gutter,below?a.bottom+gap:a.top-gap-list.offsetHeight)+"px";
  }
  function highlight(i,scroll) {
    const s=active;
    if(!s?.enabled(i))return;
    s.rowNodes[s.index]?.classList.remove("is-active");
    s.index=i;
    const row=s.rowNodes[i];
    row.classList.add("is-active");
    s.entry.trigger.setAttribute("aria-activedescendant",row.id);
    if(scroll){
      if(row.offsetTop<s.list.scrollTop)s.list.scrollTop=row.offsetTop;
      else if(row.offsetTop+row.offsetHeight>s.list.scrollTop+s.list.clientHeight)
        s.list.scrollTop=row.offsetTop+row.offsetHeight-s.list.clientHeight;
    }
  }
  function dismiss(immediate=false){
    const s=active;
    if(!s)return;
    active=null;
    s.anim?.cancel();
    s.entry.trigger.setAttribute("aria-expanded","false");
    s.entry.trigger.removeAttribute("aria-activedescendant");
    s.list.inert=true;s.list.setAttribute("aria-hidden","true");
    // Hide the closing list from accessibility immediately and finish just the visual transition.
    if(immediate||!s.entry.trigger.isConnected){s.list.remove();return}
    const anim=runMorph(s.list,s.entry.trigger,true);
    if(!anim){s.list.remove();return}
    closing=s.list;
    anim.finished.then(()=>{s.list.remove();if(closing===s.list)closing=null},()=>{s.list.remove()});
  }
  function commit(i){
    const s=active;
    if(!s?.enabled(i))return;
    const {native}=s.entry;
    dismiss();
    if(native.selectedIndex===i)return;
    native.selectedIndex=i;sync(native);
    native.dispatchEvent(new Event("input",{bubbles:true}));
    native.dispatchEvent(new Event("change",{bubbles:true}));
  }
  function keys(e,entry){
    if(e.ctrlKey||e.metaKey||e.altKey||e.isComposing)return;
    const showing=active?.entry===entry;
    if(e.key==="Tab"){if(showing)dismiss();return}
    if(e.key==="Escape"&&showing){
      e.preventDefault();e.stopPropagation();dismiss();return;
    }
    if(["Enter"," "].includes(e.key)){
      e.preventDefault();e.stopPropagation();
      if(e.repeat)return;
      if(showing)commit(active.index);else open(entry);
      return;
    }
    if(["ArrowDown","ArrowUp","Home","End"].includes(e.key)){
      e.preventDefault();
      if(!showing){open(entry,e.key==="Home"?"first":e.key==="End"?"last":null);return}
      const s=active, n=s.options.length;
      if(e.key==="Home"){highlight(s.options.findIndex((_,i)=>s.enabled(i)),true);return}
      if(e.key==="End"){highlight(s.options.findLastIndex((_,i)=>s.enabled(i)),true);return}
      const step=e.key==="ArrowDown"?1:-1;
      for(let i=s.index+step;i>=0&&i<n;i+=step)if(s.enabled(i)){highlight(i,true);break}
      return;
    }
    if(e.key.length===1){
      if(!showing)open(entry);
      if(active?.entry!==entry)return;
      e.preventDefault();const now=performance.now(),s=active,letter=e.key.toLocaleLowerCase();
      s.typed=now-s.typedAt>650?"":s.typed;s.typed+=letter;s.typedAt=now;
      let found=s.options.findIndex((opt,i)=>s.enabled(i)&&opt.label.toLocaleLowerCase().startsWith(s.typed));
      if(found<0)found=s.options.findIndex((opt,i)=>s.enabled(i)&&opt.label.toLocaleLowerCase().startsWith(letter));
      if(found>=0)highlight(found,true);
    }
  }
  function disclosures(root,selector="details"){
    for(const detail of root.querySelectorAll(selector)){
      if(detail.classList.contains("td-disclosure"))continue;
      const summary=detail.querySelector(":scope > summary");
      if(!summary)continue;
      const content=box("td-disclosure-content");
      for(const child of [...detail.childNodes])if(child!==summary)content.append(child);
      detail.append(content);
      detail.classList.add("td-disclosure");summary.append(icon("chevron"));
      let anim=null,expanded=detail.open;
      summary.addEventListener("click",e=>{
        e.preventDefault();
        const before=detail.open?content.getBoundingClientRect().height:0;
        anim?.cancel();anim=null;
        expanded=!expanded;
        content.inert=!expanded;
        if(!motion()||!content.animate){detail.open=expanded;return}
        if(expanded)detail.open=true;
        const end=expanded?content.scrollHeight:0;
        anim=content.animate([{height:before+"px",opacity:expanded?.35:1},
          {height:end+"px",opacity:expanded?1:0}],{duration:expanded?235:180,easing:ease,fill:"none"});
        const token=anim;
        token.finished.then(()=>{if(anim===token){detail.open=expanded;anim=null}},()=>{});
      });
    }
  }

  function confirmAction(title,copy,yesLabel="確定",anchor=document.activeElement){
    if(document.querySelector(".td-confirm[open]"))return Promise.resolve(false);
    dismiss(true);
    if(!(anchor instanceof HTMLElement)||anchor===document.body||!anchor.isConnected)anchor=null;
    const id="td-confirm-"+ ++sequence, no=el("button",{type:"button",autofocus:true},"返回"),yes=el("button",{type:"button",className:"primary"},yesLabel);
    const modal=el("dialog",{className:"td-confirm","aria-labelledby":id+"-title","aria-describedby":id+"-body"},
      el("h2",{id:id+"-title"},title),el("p",{id:id+"-body"},copy),box("td-confirm-actions",no,yes));
    return new Promise(resolve=>{
      let closing=false;
      function settle(choice){
        if(closing)return;
        closing=true;
        const finish=()=>{modal.close();modal.remove();if(anchor?.isConnected)anchor.focus({preventScroll:true});resolve(choice)};
        modal.getAnimations().forEach(a=>a.cancel());
        const anim=anchor?.isConnected?runMorph(modal,anchor,true):null;
        if(anim)anim.finished.then(finish,finish);else finish();
      }
      no.addEventListener("click",()=>settle(false));yes.addEventListener("click",()=>settle(true));
      modal.addEventListener("cancel",e=>{e.preventDefault();settle(false)});
      modal.addEventListener("click",e=>{
        const b=modal.getBoundingClientRect();
        if(e.target===modal&&(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom))settle(false);
      });
      document.body.append(modal);modal.showModal();
      if(anchor?.isConnected)runMorph(modal,anchor);
      else if(motion()&&modal.animate)modal.animate([{opacity:.35,transform:"translateY(6px) scale(.97)",boxShadow:"0 2px 6px var(--shadow)"},
        {opacity:1,transform:"none",boxShadow:getComputedStyle(modal).boxShadow}],{duration:215,easing:ease});
    });
  }

  document.addEventListener("pointerdown",e=>{
    if(active&&!active.entry.wrap.contains(e.target)&&!active.list.contains(e.target))dismiss();
  });
  const queuePlace=()=>{
    if(!active||repositionFrame)return;
    repositionFrame=requestAnimationFrame(()=>{repositionFrame=0;place()});
  };
  window.addEventListener("resize",queuePlace);
  window.addEventListener("scroll",e=>{if(!(e.target instanceof Node)||!active?.list.contains(e.target))queuePlace()},{capture:true,passive:true});
  return {enhance,disclosures,focus,sync,icon,motion,dismiss,confirm:confirmAction};
})();
