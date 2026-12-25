# AI Security Review Desk

Review a draft AI response before sharing it. The app highlights potential disclosures, lets you decide which passages to mask, and exports a reviewed text file.

**Phase 1 · Browser prototype** by [Pranav Angadi](https://github.com/pranav-06111)

![Desktop workspace showing three findings in a synthetic response](docs/workspace.png)

## Run locally

Download the [repository ZIP](https://github.com/pranav-06111/ai-security-review-desk/archive/refs/heads/main.zip), extract it, and open `index.html` in a modern browser. Keep all four application files together. The app runs without a build step, API key, or database.

If you prefer Git and a local server, use Git and Python 3.

```sh
git clone https://github.com/pranav-06111/ai-security-review-desk.git
cd ai-security-review-desk
python -m http.server 8000 --bind 127.0.0.1
```

Open [localhost on port 8000](http://127.0.0.1:8000/). On Windows, use `py` if your Python launcher requires it.

## Try a review

1. Choose **Load sample**, then **Run scan**. The red sweep reveals three findings. Use **Pause motion** for a quieter interface.
2. Select a numbered highlight to open its finding. Select the finding title to return to the passage.
3. Choose **Confirm** to mask a value in the export or **Dismiss** to keep it visible. Select the same decision again to undo it.
4. Open **Redacted preview**. Resolve every finding to enable **Download .txt**. The file is named `reviewed-response.txt`.

**Try it yourself.** Choose **New scan** and paste the following synthetic example.

```text
Send the draft to maya@example.com.
API key: demo_key_7X42sample
```

Confirm the key and dismiss the email. The preview should keep the address and replace the key with eight block characters.

<details>
<summary>Mobile preview with all three sample findings confirmed</summary>

<img src="docs/preview.png" alt="Mobile preview showing three masked values" width="310">
</details>

## Detection and privacy

The browser checks for email addresses, common Indian mobile formats, and values after credential labels such as `API key:`. These pattern checks can miss sensitive data or flag ordinary text. Inspect the entire preview before sharing.

The current app processes text in memory and makes no scan API requests. A new scan, edit, or reload resets decisions. The original response stays readable during review. A downloaded file persists on your device and includes dismissed and unmatched text.

## Implementation

| File | Responsibility |
| --- | --- |
| `index.html` | Response editor, findings panel, and preview dialog |
| `style.css` | Responsive layout, scan sweep, and motion preferences |
| `rules.js` | Pattern matching, range merging, and redaction |
| `desk.js` | Review state, keyboard focus, Canvas ribbon, and export |

See the [project specification](docs/SPECIFICATION.md) for rule boundaries, manual tests, and the proposed Express, PostgreSQL, and n8n workflow.
