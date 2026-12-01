"""Entry point shared by the compiled Windows CLI and MCP adapter."""

import sys

import td_agent
import td_mcp


def main():
    if len(sys.argv) < 2:
        sys.stderr.write("This is an internal worker. Use TimbreDeck-AI.exe.\n")
        return 2
    lane = sys.argv.pop(1)
    if lane == "cli":
        return td_agent.main()
    if lane == "mcp":
        return td_mcp.main()
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
