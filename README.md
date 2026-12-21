# ChatGPT Prompt Nav

`chatgpt-prompt-nav` is a Chrome and Brave extension that adds a narrow prompt rail to ChatGPT. Jump back to what you asked without scrolling through long replies.

![ChatGPT Prompt Nav demo](assets/demo.gif)

[Installation instructions](#install-in-chrome-or-brave)

## Features

- Hover over a tick or focus it with Tab to preview a prompt. Click it or press Enter to jump there. The longer tick marks your current position.
- When ChatGPT loads a conversation's message list, the rail can show prompts that aren't on screen. Otherwise, it remembers prompts as you scroll. A `⋯` button lets you go to the top to load earlier turns.
- Opening a conversation never moves the page. Scroll during a jump to cancel it.

## Install in Chrome or Brave

1. On GitHub, choose **Code → Download ZIP**, then extract the ZIP. No build is needed.
2. Open `chrome://extensions` in Chrome or `brave://extensions` in Brave and enable **Developer mode**.
3. Click **Load unpacked** and select the extracted folder that contains `manifest.json`.
4. Confirm **ChatGPT Prompt Nav** appears in your extensions list. Refresh any open ChatGPT tabs, then open a conversation.

To update, replace the files in the loaded folder, click **Reload** on the extension card, and refresh ChatGPT.

## Privacy

The extension runs only on `chatgpt.com` and `chat.openai.com`. All processing happens locally in your browser. It reads rendered prompts and passively observes responses to ChatGPT's own conversation requests. It makes no network requests of its own, reads no session tokens, and does not persist or transmit conversation data.

## License

[MIT](LICENSE). This is an independent project, not affiliated with OpenAI.
