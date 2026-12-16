import $ from '@david/dax';
import { copy, exists } from '@std/fs';
import { dirname, fromFileUrl, join } from '@std/path';

export const ROOT = dirname(dirname(fromFileUrl(import.meta.url)));

export const PATCHES_DIR = join(ROOT, 'patches');
export const SRC_DIR = join(ROOT, 'src');
export const TARGET_DIR = join(ROOT, 'upstream');
export const TARGET_SRC_DIR = join(TARGET_DIR, 'src');

export async function ensureUpstream() {
	if (!await exists(join(TARGET_DIR, '.git'))) {
		await $`git submodule update --init --checkout --recursive upstream`
			.cwd(ROOT);
	}
}

export async function resetUpstream() {
	await ensureUpstream();
	await $`git reset --hard HEAD`
		.cwd(TARGET_DIR);
	await $`git submodule foreach --recursive git reset --hard HEAD`
		.cwd(TARGET_DIR);
	await $`git clean -fdx`
		.cwd(TARGET_DIR);
}

export async function patch(noReset: boolean = false) {
	if (!noReset) {
		await resetUpstream();
	} else {
		await ensureUpstream();
	}

	const patches = (await Array.fromAsync(Deno.readDir(PATCHES_DIR)))
		.filter(p => p.isFile && p.name.endsWith('.patch'))
		.sort((a, b) => (a.name > b.name) as unknown as number);
	for (const file of patches) {
		console.log(`--- ${file.name}`);
		await $`git apply ${join(PATCHES_DIR, file.name)} --ignore-whitespace --recount --verbose`.cwd(TARGET_DIR);
	}
}

export async function updateSrc() {
	await ensureUpstream();

	await copy(TARGET_SRC_DIR, SRC_DIR, { overwrite: true });

	const icuPath = 'third_party/icu/common/icudtl.dat';
	await Deno.mkdir(join(ROOT, dirname(icuPath)), { recursive: true });
	await copy(join(TARGET_DIR, icuPath), join(ROOT, icuPath), { overwrite: true });
}

export async function latestCommit(): Promise<[commit: string, version: string]> {
	await ensureUpstream();

	const res = (await $`git ls-remote --refs --sort='-version:refname' origin`.cwd(TARGET_DIR).stdout('piped'));
	const [ commit, ref ] = res.stdout.split('\n')
		.filter(Boolean)
		.map(c => c.split('\t'))
		.filter(x => x[1].startsWith('refs/tags/v'))
		[0];
	return [ commit, ref.replace(/^refs\/tags\/v?/, '').replace(/\^\{}$/, '') ];
}
