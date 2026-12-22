import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

const dom = new JSDOM("", { url: "https://mail.example/" });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.DOMParser = dom.window.DOMParser;
globalThis.Node = dom.window.Node;
const bundle = await build({
	stdin: {
		contents: 'export * from "./src/components/compose/rich-text-utils"; export { sanitizeEditorHtml, sanitizeEmailHtml } from "./src/lib/email/html";',
		resolveDir: process.cwd(),
		loader: "ts",
	},
	bundle: true, write: false, platform: "browser", format: "esm", tsconfig: "tsconfig.json",
});
const { applyMailboxSignatureHtml, isSignatureOnlyHtml, sanitizeEditorHtml, sanitizeEmailHtml } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`);

const htmlSignature = `<table bgcolor="#171916"><tr><td style="background-image:linear-gradient(#000,#111)">
<img src="https://cdn.example/icon.png" alt="Site"><div>Acme &amp; Co</div>
<a href="https://acme.example">acme.example</a> <a href="mailto:hi@acme.example">hi@acme.example</a></td></tr></table>`;
const signatures = { "plain text": "Regards,\nAcme & Co", HTML: htmlSignature, "HTML without images": "<b>Acme</b><br>Sales" };

/** What the contentEditable editor emits after rendering the value and losing focus. */
function throughEditor(html) {
	const element = document.createElement("div");
	element.innerHTML = sanitizeEditorHtml(html);
	return sanitizeEmailHtml(element.innerHTML, { forOutgoing: true }) ?? "";
}

for (const [kind, signature] of Object.entries(signatures)) {
	test(`${kind} signature alone is not draft content`, () => {
		const body = applyMailboxSignatureHtml("", "", signature);
		assert.equal(isSignatureOnlyHtml(body, signature), true);
		assert.equal(isSignatureOnlyHtml(throughEditor(body), signature), true);
	});

	test(`text or an image next to the ${kind} signature is draft content`, () => {
		const body = applyMailboxSignatureHtml("", "", signature);
		assert.equal(isSignatureOnlyHtml(`<div>Hello</div>${body}`, signature), false);
		assert.equal(isSignatureOnlyHtml(throughEditor(`<div>Hello</div>${body}`), signature), false);
		assert.equal(isSignatureOnlyHtml(`${body}<img src="https://cdn.example/photo.png">`, signature), false);
	});
}

test("without a signature, any text is draft content", () => {
	assert.equal(isSignatureOnlyHtml("", null), true);
	assert.equal(isSignatureOnlyHtml("<div>Hello</div>", null), false);
});

test("a removed or edited signature is draft content only when text remains", () => {
	assert.equal(isSignatureOnlyHtml("<div>Acme</div>", htmlSignature), false);
});
