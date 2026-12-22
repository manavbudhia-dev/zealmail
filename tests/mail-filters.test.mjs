import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test, { after, beforeEach } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { drizzle } from "drizzle-orm/sqlite-proxy";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const temporary = mkdtempSync(join(root, "node_modules", "mail-filters-test-"));
after(() => rmSync(temporary, { recursive: true, force: true }));

const mocks = {
	"next/server": "export const NextResponse={json:(data,init)=>Response.json(data,init)};",
	"@/db": "export function getDb(){return globalThis.filterDb}",
	"@/lib/cloudflare": "export function getEnv(){return {}}",
	"@/lib/auth/cookies": "export async function requireUser(){return {id:'u1',role:'user'}}",
	"@/lib/mailboxes/access": "export async function getMailboxAccessLevel(db,user,id){return id==='m1'?{canRead:true,canManage:true,mailbox:{id,userId:'u1',domainId:'d1'}}:null}",
};
await build({
	stdin: {
		contents: `
			export * as rules from "./src/app/api/routing-rules/route";
			export * as rule from "./src/app/api/routing-rules/[id]/route";
			export * as apply from "./src/app/api/routing-rules/[id]/apply/route";
			export * as folders from "./src/app/api/folders/route";
			export * as folder from "./src/app/api/folders/[id]/route";
			export { resolveInboxRuleDestination, resolveInboundAddress, matchesConditions } from "./src/lib/email/routing";
			export { splitConditions } from "./src/components/mail-filters/utils";`,
		resolveDir: root,
		loader: "ts",
	},
	outfile: join(temporary, "filters.mjs"),
	bundle: true,
	platform: "node",
	format: "esm",
	packages: "external",
	alias: { "@": join(root, "src") },
	logLevel: "silent",
	plugins: [{ name: "mocks", setup(builder) {
		builder.onResolve({ filter: /.*/ }, ({ path }) => path in mocks ? { path, namespace: "mock" } : undefined);
		builder.onLoad({ filter: /.*/, namespace: "mock" }, ({ path }) => ({ contents: mocks[path], loader: "js" }));
	} }],
});
const app = await import(pathToFileURL(join(temporary, "filters.mjs")).href);

const migrations = join(root, "drizzle", "migrations");
let sqlite;
function setup({ migrated = true } = {}) {
	sqlite?.close();
	sqlite = new DatabaseSync(":memory:");
	for (const name of readdirSync(migrations).filter((file) => file.endsWith(".sql")).sort()) {
		if (!migrated && name.startsWith("0091")) continue;
		sqlite.exec(readFileSync(join(migrations, name), "utf8"));
	}
	const run = (sql, params, method) => {
		const query = sqlite.prepare(sql);
		if (method === "run") { query.run(...params); return { rows: [] }; }
		query.setReturnArrays(true);
		return { rows: query.all(...params) };
	};
	globalThis.filterDb = drizzle(async (...query) => run(...query), async (queries) => {
		sqlite.exec("BEGIN");
		try {
			const results = queries.map(({ sql, params, method }) => run(sql, params, method));
			sqlite.exec("COMMIT");
			return results;
		} catch (error) { sqlite.exec("ROLLBACK"); throw error; }
	});
	sqlite.exec(`
		INSERT INTO users(id,email,password_hash,name,created_at) VALUES ('u1','me@example.test','x','Me',0);
		INSERT INTO domains(id,user_id,zone_id,hostname,status,created_at) VALUES ('d1','u1','z','example.test','active',0);
		INSERT INTO mailboxes(id,user_id,domain_id,local_part,created_at) VALUES ('m1','u1','d1','me',0);
	`);
}
beforeEach(() => setup());
after(() => { sqlite?.close(); delete globalThis.filterDb; });

const request = (method, body) => new Request("https://mail.test/", { method, ...(body ? { body: JSON.stringify(body) } : {}) });
const context = (id) => ({ params: Promise.resolve({ id }) });
async function call(response) { const result = await response; return { status: result.status, body: await result.json() }; }
async function createFolder(name, showAsTab = false) {
	const { status, body } = await call(app.folders.POST(request("POST", { mailboxId: "m1", name, showAsTab })));
	assert.equal(status, 200);
	return body.id;
}
const rule = (overrides) => ({ mailboxId: "m1", matchField: "sender", matchOperator: "contains", matchValue: "@bank.test", priority: 10, ...overrides });
const createRule = (overrides) => call(app.rules.POST(request("POST", rule(overrides))));
const deliver = (mail) => app.resolveInboxRuleDestination(globalThis.filterDb, { mailboxId: "m1", toAddress: "me@example.test", ...mail });
let sequence = 0;
function addMessage({ from = "a@bank.test", to = "me@example.test", subject = "Hi", text = "", status = "received", folder = null, direction = "inbound", at = 1000 }) {
	const id = `msg${String(++sequence).padStart(5, "0")}`;
	sqlite.prepare("INSERT INTO messages(id,user_id,mailbox_id,direction,from_addr,to_addr,subject,text_body,status,folder_id,created_at) VALUES (?,'u1','m1',?,?,?,?,?,?,?,?)").run(id, direction, from, to, subject, text, status, folder, at);
	return id;
}
const stored = (id) => ({ ...sqlite.prepare("SELECT status, folder_id AS folder, read, starred FROM messages WHERE id=?").get(id) });

test("a filter files new mail only when every condition matches", async () => {
	const folder = await createFolder("Bank", true);
	const created = await createRule({ destination: `folder:${folder}`, markRead: true, star: true, conditions: [
		{ field: "title", operator: "contains", value: "statement" },
		{ field: "title", operator: "not_contains", value: "promo" },
	] });
	assert.equal(created.status, 200);
	const filed = { status: "received", folderId: folder, markRead: true, star: true };
	const inbox = { status: "received", folderId: null, markRead: false, star: false };
	assert.deepEqual(await deliver({ fromAddress: "Bank <x@bank.test>", subject: "Your Statement" }), filed);
	assert.deepEqual(await deliver({ fromAddress: "x@bank.test", subject: "Statement promo" }), inbox);
	assert.deepEqual(await deliver({ fromAddress: "x@bank.test", subject: "Hello" }), inbox);
	assert.deepEqual(await deliver({ fromAddress: "x@other.test", subject: "Statement" }), inbox);
});

test("unreadable stored conditions stop a filter instead of widening it", async () => {
	const folder = await createFolder("Bank");
	const { body } = await createRule({ destination: `folder:${folder}`, conditions: [{ field: "title", operator: "contains", value: "x" }] });
	for (const broken of ["{", "{}", '[{"field":"nope","operator":"contains","value":"x"}]']) {
		sqlite.prepare("UPDATE routing_rule_options SET conditions=? WHERE rule_id=?").run(broken, body.id);
		assert.equal((await deliver({ fromAddress: "x@bank.test", subject: "x" })).folderId, null);
	}
});

test("a filter may keep mail in the inbox and only flag it, but must do something", async () => {
	assert.equal((await createRule({ destination: "inbox" })).status, 400);
	assert.equal((await createRule({ destination: "inbox", star: true })).status, 200);
	assert.deepEqual(await deliver({ fromAddress: "x@bank.test" }), { status: "received", folderId: null, markRead: false, star: true });
});

test("forwarding honours extra conditions and refuses ones on the body", async () => {
	const forward = { destination: "forward", forwardTo: "else@where.test" };
	assert.equal((await createRule({ ...forward, conditions: [{ field: "content", operator: "not_contains", value: "x" }] })).status, 400);
	assert.equal((await createRule({ ...forward, conditions: [{ field: "title", operator: "contains", value: "urgent" }] })).status, 200);
	const resolve = (subject) => app.resolveInboundAddress(globalThis.filterDb, "me@example.test", "x@bank.test", { mailboxForwards: { subject } });
	assert.equal((await resolve("urgent")).action, "forward");
	assert.equal((await resolve("later")).action, "store");
});

test("editing replaces or clears the extra conditions", async () => {
	const folder = await createFolder("Bank");
	const { body } = await createRule({ destination: `folder:${folder}`, markRead: true, conditions: [{ field: "title", operator: "contains", value: "x" }] });
	const list = async () => (await call(app.rules.GET(new Request("https://mail.test/?mailboxId=m1")))).body.rules[0];
	assert.deepEqual((await list()).conditions, [{ field: "title", operator: "contains", value: "x" }]);
	assert.equal((await call(app.rule.PATCH(request("PATCH", rule({ destination: `folder:${folder}`, star: true })), context(body.id)))).status, 200);
	assert.deepEqual([(await list()).conditions, (await list()).markRead, (await list()).star], [[], false, true]);
	assert.equal((await call(app.rule.PATCH(request("PATCH", rule({ destination: "trash" })), context(body.id)))).status, 200);
	assert.equal(sqlite.prepare("SELECT count(*) AS n FROM routing_rule_options").get().n, 0);
});

test("applying a filter changes only matching inbox mail, across pages", async () => {
	const folder = await createFolder("Bank");
	const other = await createFolder("Other");
	const { body } = await createRule({ destination: `folder:${folder}`, markRead: true });
	const matching = Array.from({ length: 450 }, () => addMessage({}));
	const untouched = [addMessage({ from: "a@other.test" }), addMessage({ status: "trash" }), addMessage({ status: "archived" }), addMessage({ folder: other }), addMessage({ direction: "outbound" })];
	const before = untouched.map(stored);
	let cursor = null; let total = 0; let pages = 0;
	do {
		const page = await call(app.apply.POST(request("POST", { cursor }), context(body.id)));
		assert.equal(page.status, 200);
		total += page.body.matched; cursor = page.body.nextCursor; pages++;
	} while (cursor);
	assert.deepEqual([total, pages], [450, 2]);
	for (const id of matching) assert.deepEqual(stored(id), { status: "received", folder, read: 1, starred: 0 });
	assert.deepEqual(untouched.map(stored), before);
	assert.equal((await call(app.apply.POST(request("POST", { cursor: "bad" }), context(body.id)))).status, 400);
});

test("applying matches the body and any of several recipients", async () => {
	const folder = await createFolder("Team");
	const { body } = await createRule({ matchField: "recipient", matchOperator: "exact", matchValue: "team@example.test", destination: `folder:${folder}`, conditions: [{ field: "content", operator: "contains", value: "invoice" }] });
	const yes = addMessage({ to: "Me <me@example.test>, Team <team@example.test>", text: "Your Invoice" });
	const no = addMessage({ to: "me@example.test, team@example.test", text: "hello" });
	assert.equal((await call(app.apply.POST(request("POST", {}), context(body.id)))).body.matched, 1);
	assert.deepEqual([stored(yes).folder, stored(no).folder], [folder, null]);
});

test("folders can be renamed, turned into tabs and deleted with their filters", async () => {
	const folder = await createFolder("Bank");
	await createFolder("Taken");
	const list = async () => (await call(app.folders.GET(new Request("https://mail.test/?mailboxId=m1")))).body.folders.find((item) => item.id === folder);
	assert.equal((await list()).showAsTab, false);
	assert.equal((await call(app.folder.PATCH(request("PATCH", { name: "Taken" }), context(folder)))).status, 409);
	assert.equal((await call(app.folder.PATCH(request("PATCH", { name: "Money", showAsTab: true }), context(folder)))).status, 200);
	assert.deepEqual([(await list()).name, (await list()).showAsTab], ["Money", true]);
	assert.equal((await call(app.folder.PATCH(request("PATCH", { name: "Cash" }), context(folder)))).status, 200);
	assert.equal((await list()).showAsTab, true, "a rename leaves the tab alone");
	await createRule({ destination: `folder:${folder}`, star: true });
	const mail = addMessage({ folder });
	assert.equal((await call(app.folder.DELETE(request("DELETE"), context(folder)))).status, 200);
	assert.deepEqual(stored(mail), { status: "received", folder: null, read: 0, starred: 0 });
	for (const table of ["routing_rules", "routing_rule_options", "folder_tabs"]) assert.equal(sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get().n, 0, table);
});

test("folders and filters of other mailboxes are out of reach", async () => {
	sqlite.exec("INSERT INTO mailboxes(id,user_id,domain_id,local_part,created_at) VALUES ('m2','u1','d1','other',0); INSERT INTO folders(id,user_id,mailbox_id,name,created_at) VALUES ('f2','u1','m2','X',0); INSERT INTO routing_rules(id,user_id,domain_id,scope,mailbox_id,pattern,match_value,action,created_at) VALUES ('r2','u1','d1','mailbox','m2','x','x','trash',0);");
	assert.equal((await call(app.folder.PATCH(request("PATCH", { name: "Y" }), context("f2")))).status, 404);
	assert.equal((await call(app.folder.DELETE(request("DELETE"), context("f2")))).status, 404);
	assert.equal((await call(app.apply.POST(request("POST", {}), context("r2")))).status, 404);
	assert.equal((await createRule({ destination: "folder:f2" })).status, 404);
});

test("before the migration mail is still filed and simple rules still work", async () => {
	setup({ migrated: false });
	const folder = await createFolder("Bank");
	const { status, body } = await createRule({ destination: `folder:${folder}` });
	assert.equal(status, 200);
	assert.equal((await deliver({ fromAddress: "x@bank.test" })).folderId, folder);
	assert.equal((await call(app.rule.PATCH(request("PATCH", rule({ destination: "spam" })), context(body.id)))).status, 200);
	assert.equal((await call(app.folder.PATCH(request("PATCH", { name: "New", showAsTab: false }), context(folder)))).status, 200);
	for (const refused of [
		await createRule({ destination: `folder:${folder}`, markRead: true }),
		await call(app.folders.POST(request("POST", { mailboxId: "m1", name: "Tab", showAsTab: true }))),
	]) {
		assert.equal(refused.status, 503);
		assert.match(refused.body.error, /Update database/);
	}
	assert.equal(sqlite.prepare("SELECT count(*) AS n FROM routing_rules").get().n, 1);
	assert.equal(sqlite.prepare("SELECT count(*) AS n FROM folders").get().n, 1);
});

test("the dialog stores a positive condition first and refuses exclusions alone", () => {
	const not = { field: "title", operator: "not_contains", value: "a" };
	assert.equal(app.splitConditions([not]), null);
	assert.deepEqual(app.splitConditions([not, { field: "sender", operator: "exact", value: " b@c.d " }]), { matchField: "sender", matchOperator: "exact", matchValue: "b@c.d", conditions: [not] });
});
