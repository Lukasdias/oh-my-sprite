# oh-my-sprite

A Windows-first workspace for turning concept art into editable Aseprite sprites.

**Design stage.** This checkout contains the specification, local Codex skills and verification tools. The app, API and MCP server are planned.

- [Product and acceptance criteria](docs/product.md)
- [Architecture and contracts](docs/architecture.md)
- [Instructions for coding agents](AGENTS.md)
- [Evidence register](evidence.json)

Open this folder as the project root. Run these checks from PowerShell with Python 3.11+ and Git. No provider account or dependencies are required.

```powershell
python scripts/check.py
python -m unittest discover -s tests -v
```

The check validates the register, reruns registered automated checks for verified claims and checks skill metadata. In a Git checkout rooted here it also flags tracked environment files. It cannot assess artwork, prove arbitrary prose true or detect every secret. Review the staged diff before publication. Choose a distribution license before release.
