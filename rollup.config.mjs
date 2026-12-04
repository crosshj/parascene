import fs from "node:fs/promises";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import CleanCSS from "clean-css";
import terser from "@rollup/plugin-terser";
import { nodeResolve } from '@rollup/plugin-node-resolve';
import { renderServiceWorker } from "./scripts/renderServiceWorker.js";

const appRoot = path.dirname(fileURLToPath(import.meta.url));
const buildDir = path.join(appRoot, "build");
const isProduction = process.env.NODE_ENV === "production";
let loggedSupabaseCircular = false;

function sharedOnWarn(warning, warn) {
	if (
		warning.code === 'CIRCULAR_DEPENDENCY' &&
		Array.isArray(warning.ids) &&
		warning.ids.some((id) => id && id.includes('/webauthn'))
	) {
		if (!loggedSupabaseCircular) {
			console.log('[rollup] suppressed circular dep warning for Supabase WebAuthn modules');
			loggedSupabaseCircular = true;
		}
		return;
	}
	warn(warning);
}

function assertClientBoundary() {
	return {
		name: 'assert-client-boundary',
		buildStart() {
			assertClientBoundaryOnDisk();
		},
		generateBundle() {
			const outside = [...this.getModuleIds()].filter((id) => {
				if (!path.isAbsolute(id) || id.startsWith('\0')) return false;
				const relative = path.relative(appRoot, id);
				if (relative === '_legacy' || relative.startsWith(`_legacy${path.sep}`)) return true;
				return relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative);
			});
			if (outside.length) {
				throw new Error([
					'Browser bundle source must stay in the app root.',
					'_legacy/ is reference only. Copy the required implementation into the app and update its imports.',
					'Outside source modules:',
					...outside.sort().map((id) => `  - ${id}`),
				].join('\n'));
			}
		},
	};
}

export function assertClientBoundaryOnDisk() {
	const vendorMirror = path.join(appRoot, 'client', 'vendor');
	if (existsSync(vendorMirror)) {
		const entries = listFiles(vendorMirror).map((entry) => `  - ${path.relative(appRoot, entry)}`);
		throw new Error([
			'client/vendor is not an allowed migration boundary.',
			'Place each ported module in its owning client directory and update imports to that canonical path.',
			'Do not preserve a mirrored WWW tree or forwarding wrappers.',
			entries.length ? 'Found:' : 'The directory is empty; remove it from the deployment source.',
			...entries,
		].join('\n'));
	}
	assertServerBoundaryOnDisk();
}

function assertServerBoundaryOnDisk() {
	const serverRoot = path.join(appRoot, 'server');
	const violations = [];
	for (const file of listFiles(serverRoot).filter((entry) => entry.endsWith('.js'))) {
		const source = readFileSync(file, 'utf8');
		const imports = source.matchAll(/(?:from\s*|import\s*\(\s*|import\s*)(?:['"])([^'"]+)(?:['"])/g);
		for (const [, specifier] of imports) {
			const resolved = specifier.startsWith('.')
				? path.resolve(path.dirname(file), specifier)
				: specifier;
			const relative = path.relative(appRoot, resolved).split(path.sep).join('/');
			if (relative === 'client' || relative.startsWith('client/')) {
				violations.push(`  - ${path.relative(appRoot, file)} → ${specifier}`);
			}
		}
	}
	if (violations.length) {
		throw new Error([
			'The server must not import client modules.',
			'Move cross-runtime helpers into shared/ and expose them through server/shared.js.',
			...violations,
		].join('\n'));
	}
}

function listFiles(directory) {
	return readdirSync(directory).flatMap((name) => {
		const entry = path.join(directory, name);
		return existsSync(entry) && statSync(entry).isDirectory()
			? listFiles(entry)
			: [entry];
	});
}

function htmlStringImports() {
	return {
		name: "html-string-imports",
		async load(id) {
			if (!id.endsWith(".html")) return null;
			this.addWatchFile(id);
			const source = await fs.readFile(id, "utf8");
			return `export default ${JSON.stringify(source)};`;
		}
	};
}

function emitImportedCss() {
	const cssSources = new Map();
	return {
		name: "emit-imported-css",
		buildStart() {
			cssSources.clear();
			return fs.rm(buildDir, { recursive: true, force: true });
		},
		async load(id) {
			if (!id.endsWith(".css")) return null;
			this.addWatchFile(id);
			cssSources.set(id, await fs.readFile(id, "utf8"));
			return "export default {};";
		},
		generateBundle() {
			// File reads finish asynchronously. Emit CSS in module import order,
			// so component overrides always follow their foundational styles.
			const visited = new Set();
			const ordered = [];
			const visit = (id) => {
				if (visited.has(id)) return;
				visited.add(id);
				const info = this.getModuleInfo(id);
				for (const dependency of [...info?.importedIds || [], ...info?.dynamicallyImportedIds || []]) visit(dependency);
				if (cssSources.has(id)) ordered.push(cssSources.get(id));
			};
			for (const id of this.getModuleIds()) if (this.getModuleInfo(id)?.isEntry) visit(id);
			const source = ordered.join("\n\n");
			const minified = new CleanCSS({ level: 1 }).minify(source);
			if (minified.errors.length) throw new Error(minified.errors.join("\n"));
			this.emitFile({ type: "asset", name: "app.css", source: minified.styles });
		},
		async writeBundle(_options, bundle) {
			const entry = Object.values(bundle).find((output) =>
				output.type === "chunk" && output.isEntry &&
				output.facadeModuleId === path.join(appRoot, "client", "app.js")
			);
			const jsFile = entry?.fileName;
			const cssFile = Object.keys(bundle).find((fileName) => fileName.endsWith(".css"));
			if (!jsFile || !cssFile) throw new Error("Rollup did not produce the app JavaScript and CSS assets");
			const appBuild = createHash("sha256").update(bundle[jsFile].code).digest("hex").slice(0, 12);
			await fs.writeFile(path.join(buildDir, "manifest.json"), JSON.stringify({ js: jsFile, css: cssFile, appBuild }, null, 2) + "\n", "utf8");
		}
	};
}

function emitServiceWorker() {
	const shellFiles = [
		path.join(appRoot, "public", "typography.css"),
		path.join(appRoot, "public", "entry-action.css")
	];
	return {
		name: "emit-service-worker",
		buildStart() {
			for (const file of shellFiles) this.addWatchFile(file);
		},
		async writeBundle(_options, bundle) {
			const entry = Object.values(bundle).find((output) =>
				output.type === "chunk" && output.isEntry &&
				output.facadeModuleId === path.join(appRoot, "client", "app.js")
			);
			const jsFile = entry?.fileName;
			const cssFile = Object.keys(bundle).find((fileName) => fileName.endsWith(".css"));
			if (!jsFile || !cssFile || !entry || entry.type !== "chunk") return;
			const extras = await Promise.all(shellFiles.map(async (file) => fs.readFile(file)));
			const version = createHash("sha256")
				.update(entry.code)
				.update(jsFile)
				.update(cssFile)
				.update(Buffer.concat(extras))
				.digest("hex")
				.slice(0, 16);
			const shell = [
				`/build/${jsFile}`,
				`/build/${cssFile}`,
				"/typography.css",
				"/entry-action.css"
			];
			await fs.writeFile(path.join(buildDir, "sw.js"), renderServiceWorker({ version, shell }));
		}
	};
}

export default {
	onwarn: sharedOnWarn,
	watch: { clearScreen: false },
	input: path.join(appRoot, "client", "app.js"),
	output: {
		dir: buildDir,
		format: "es",
		inlineDynamicImports: true,
		sourcemap: !isProduction,
		entryFileNames: "app.[hash].js",
		assetFileNames: "app.[hash][extname]"
	},
	plugins: [
		assertClientBoundary(),
		nodeResolve({ browser: true }),
		htmlStringImports(),
		emitImportedCss(),
		emitServiceWorker(),
		...(isProduction ? [terser()] : []),
	]
};
