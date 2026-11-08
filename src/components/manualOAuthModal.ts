import { App, Modal, Setting, Notice } from "obsidian";
import type AtmospherePlugin from "../main";

export class ManualOAuthModal extends Modal {
	plugin: AtmospherePlugin;

	constructor(app: App, plugin: AtmospherePlugin) {
		super(app);
		this.plugin = plugin;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl("h2", { text: "Atmosphere sign in" });

		contentEl.createEl("p", {
			text: "If your browser did not automatically redirect back after approving sign in, copy the link from the browser page and paste it below.",
		});

		let callbackVal = "";

		new Setting(contentEl)
			.setName("Callback link or URL")
			.setDesc("Paste the callback link or the full browser URL from the approval page")
			.addText((text) => {
				text.setPlaceholder("Paste link here")
					.onChange((v) => { callbackVal = v; });
			});

		new Setting(contentEl)
			.addButton((btn) => {
				btn.setButtonText("Submit")
					.setCta()
					.onClick(() => {
						const val = callbackVal.trim();
						if (!val) {
							new Notice("Please enter or paste the callback link.");
							return;
						}
						try {
							this.plugin.client.handleOAuthCallback(val);
							new Notice("Callback submitted! Finalizing login...");
							this.close();
						} catch (err) {
							new Notice("Error processing callback: " + (err instanceof Error ? err.message : String(err)));
						}
					});
			})
			.addButton((btn) => {
				btn.setButtonText("Cancel")
					.onClick(() => {
						this.close();
					});
			});
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}
