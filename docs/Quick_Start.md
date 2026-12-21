## ⚡ Quick Start

1. Download

Download ollavox.html directly from the repository (or clone the repo):

```bash
git clone https://github.com
cd OllaVox
```

2. Enable CORS on Your Local Backend 

It is recommended to enable CORS, though this is not a strict requirement, as ollaVox can operate in both modes.

Note ollavox.html runs locally in your browser and talks to localhost, if in needed you can to allow local browser origins once:
- For Ollama:
	-macOS / Linux:

  ```bash
OLLAMA_ORIGINS="*" ollama serve
```

	-Windows (PowerShell):
  ```powershell
$env:OLLAMA_ORIGINS="*"; ollama serve
```
- For LM Studio:
	1. Open the Local Server tab (<->).
	2. Toggle Enable CORS to ON and click Start Server.

3. Launch

Double-click ollavox.html to open it in Chrome, Edge, Safari, or Firefox. Select your provider, pick a model, and start talking!
