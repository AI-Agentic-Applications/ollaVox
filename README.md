<div align="center">
  <img src="docs/img/ollavox-logo.svg" width="92px">
  <h1>
ollaVox
  </h1>

  <h2>
    For anyone who wants to communicate with LLMs using voice.
  </h2>
</div>

<div align="center">
  <img alt="HTML" src="https://img.shields.io/badge/HTML-%23E34F26.svg?logo=html5&logoColor=white">
  <img alt="CSS" src="https://img.shields.io/badge/CSS-639?logo=css&logoColor=fff">
  <img alt="JavaScript" src="https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=000">
  <img alt="JSON" src="https://img.shields.io/badge/JSON-000?logo=json&logoColor=fff">
</div>

- Core: Vanilla HTML5, CSS3 (Custom Properties + Glassmorphism), ES2022+ JavaScript.
- LLM APIs: Ollama REST API (/api/chat, /api/tags) & OpenAI-compatible LM Studio API (/v1/chat/completions, /v1/models).
- Audio I/O: Web Speech API (SpeechRecognition & SpeechSynthesis), AbortController, and optional vosk-browser WebAssembly.


## ✨ Why OllaVox?
**The zero-build, single-side-click-file to start voice & text.**

Most local LLM interfaces require heavy Docker containers, massive node_modules folders, or complex Python environments just to send a prompt. 
OllaVox puts a fast, conversational voice and text interface into one single HTML file using pure Vanilla JavaScript and native browser APIs. No Docker. No Node.js. No Python. Just double-click ollavox.html and talk to your local LLMs.

<div align="center">
<img src="/Users/alexson/Workspace_Sequoia/GH-Logic-HQ/portfolio/OllaVox/ollavox_dev_sergi/gh_pub/Sergio_Ottovini/ollaVox-fork/docs/img/ollavox-app-in-action.gif">
</div>


## Key Features

<table>
  <tr>
    <td align="center" width="33%">
      <h2>💎 Hands-Free communication</h2>
      <p> Continuous Listening: Talk naturally across multiple turns without touching your keyboard. Includes an automatic timeout-recovery loop so the mic stays open during pauses.</p>
    </td>
	<td align="center" width="33%">
      <h2>💎 Zero-Build or <br> Install</h2>
      <p>Everything lives inside Single-File ollavox.html. Open it directly from your desktop (file://) or drop it onto any static host. (It may be changed in a future).</p>
	   <br>
    </td>
    <td align="center" width="33%">
      <h2>💎 100% Offline <br>Options</h2>
      <p>Works out-of-the-box with the native Web Speech API, or switch to Vosk-Browser with a local .zip model for air-gapped offline speech recognition and cross-browser support (including Firefox & Brave).</p>
    </td>
  </tr>
    <tr>
    <td align="center" width="33%">
      <h2>💎 Multi language I/O</h2>
      <p> Each language requires additional configuration in the browser's preferred language model. Approximately 40, 700, or 1200 MB..</p><br>
    </td>
	<td align="center" width="33%">
      <h2>💎 Low-Latency <br> Sentence Streaming</h2>
      <p>Don't wait for the entire response to generate. OllaVox streams tokens and speaks each sentence aloud the millisecond it finishes generating.</p>
	  (model depends) <br><br>
    </td>
    <td align="center" width="33%">
      <h2>💎 Real-Time "Barge-In" <br> Interruption</h2>
      <p>Interrupt the AI mid-sentence just like a real conversation. Speaking over the AI—or saying customizable stop words ("stop", "cancel", "hold on", "quiet")—immediately halts audio playback and aborts the in-flight LLM stream to save tokens.</p>
    </td>
  </tr>
    <tr>
     <td align="center" width="33%">
      <h2>💎 Context Control </h2>
      <p>Configure custom Context Sizes (num_ctx) with automatic sliding-window trimming.
	  themes/backgrounds—all saved automatically in localStorage.
	  </p>
    </td>
	        <td align="center" width="33%">
      <h2>💎 Granting a persona </h2>
      <p>Edit your System Prompts.  
	  For other  extensions and features [ WIP ] stay tuned. 
	  </p><br><br>
    </td>
	        <td align="center" width="33%">
      <h2>💎 Data injections</h2>
      <p>
	  For Local RAG extensions and
	  features [ WIP ] stay tuned.
	  </p><br><br>
    </td>
  </tr>
</table>


## Read the docs

- [Quick Start](docs/Quick_Start.md)
- [Using the application](docs/Using_app.md)
- [Contributing](docs/Contributing.md)
- [Changelog](docs/CHANGELOG.md)

## 📄 License

Distributed under the MIT License [![MIT License](https://img.shields.io/badge/MIT%20License-FFFFFF)](LICENSE). See LICENSE for more information.
Would you like me to generate the complete ollavox.html code next so you have the working app ready to commit alongside this README?
