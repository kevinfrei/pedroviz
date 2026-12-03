import { $ } from 'bun';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { isArrayOfString } from '@freik/typechk';

const dump = false;

function cout(...args: unknown[]) {
  console.log(...args);
}
function cerr(...args: unknown[]) {
  console.error(...args);
}
function dout(...args: unknown[]) {
  if (dump) cout(...args);
}

const projectRoot = process.cwd();
const pkgPath = path.join(projectRoot, 'package.json');
const pkg = JSON.parse(await fs.readFile(pkgPath, 'utf8')) as {
  name: string;
  version: string;
};

const tempDir = await fs.mkdtemp(
  path.join(os.tmpdir(), 'pedroviz-release-test-'),
);
const testPort = 54321;
const serverUrl = `http://127.0.0.1:${testPort}`;
const checkUrl = serverUrl + '/api/teams';

// Pass extra args after `--` if your CLI accepts a port flag, e.g.:
// bun run release-test.ts -- --port 43127
const extraArgs = process.argv.slice(2);

let tarballPath: string | null = null;
let serverProc: ReturnType<typeof Bun.spawn> | null = null;

async function waitForServer(
  url: string,
  timeoutMs = 10_000,
): Promise<Response> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;

  while (Date.now() < deadline) {
    // Fail fast if the server process exited early
    if (serverProc && serverProc.exitCode !== null) {
      throw new Error(`Server exited early with code ${serverProc.exitCode}`);
    }

    try {
      return await fetch(url);
    } catch (err) {
      lastError = err;
      await Bun.sleep(150);
    }
  }

  throw new Error(
    `Timed out waiting for server at ${url}: ${String(lastError)}`,
  );
}

let stderrPromise: null | Promise<string> = null;
let stdoutPromise: null | Promise<string> = null;
let killed = false;
let success = false;
try {
  dout(`Building ${pkg.name}@${pkg.version} with Bun...`);
  await $`bun run prod:bundle`.cwd(projectRoot);

  dout('Packing local tgz with bun pm pack...');
  const packOutput = (
    await $`bun pm pack --destination ${tempDir}`.cwd(projectRoot).text()
  ).trim();
  const lines = packOutput.split(/\r?\n/).filter(Boolean);
  const candidate = lines.findLast((l) => l.endsWith('.tgz'))!;
  tarballPath = path.isAbsolute(candidate)
    ? candidate
    : path.join(projectRoot, candidate);
  dout(lines);
  dout(`   Packed: ${tarballPath}`);

  dout('Inspecting tarball contents...');
  const tarList = await $`tar -ztvf ${tarballPath}`.text();
  if (!tarList.includes('dist/') && !tarList.includes('dist\\')) {
    throw new Error(
      "Tarball does not include 'dist/'. Check 'files' in package.json or .npmignore.",
    );
  }
  dout("   Verified 'dist/' is present in tarball.");

  dout(`Installing tarball into isolated temp dir (${tempDir})...`);
  await $`bun init -y`.cwd(tempDir).quiet();
  await $`bun add ${tarballPath}`.cwd(tempDir);

  const binName = 'pedroviz'; // match the key in your package.json "bin" field
  const binPath = path.join(tempDir, 'node_modules', '.bin', binName);

  dout(`   Starting server via ${binPath} on port ${testPort}...`);
  process.chdir(
    path.join(projectRoot, 'src', 'server', '__tests__', 'teamcode-repo'),
  );
  const testDir = process.cwd();
  serverProc = Bun.spawn([binPath, ...extraArgs], {
    cwd: testDir,
    env: {
      ...process.env,
      PORT: String(testPort),
    },
    stdout: 'pipe',
    stderr: 'pipe',
  });
  if (
    typeof serverProc.stdout === 'number' ||
    typeof serverProc.stderr === 'number' ||
    !serverProc.stdout ||
    !serverProc.stderr
  ) {
    throw new Error('Invalid serverProc output types');
  }

  stdoutPromise = new Response(serverProc.stdout).text();
  stderrPromise = new Response(serverProc.stderr).text();

  // Just verify the index.html route
  const rootRes = await waitForServer(serverUrl);
  dout(`   GET ${serverUrl}/ -> ${rootRes.status}`);
  if (!rootRes.ok) {
    throw new Error(`Expected 2xx response from /, got ${rootRes.status}`);
  }
  dout(
    'Headers:\n',
    [...rootRes.headers.entries()].map(([k, v]) => `${k}:${v}`).join('\n'),
  );

  // Now check something fancier
  const checkRes = await fetch(checkUrl);
  dout(`   GET ${checkUrl} -> ${checkRes.status}`);

  if (!checkRes.ok) {
    dout(await checkRes.blob());
    throw new Error(
      `Expected 2xx response from ${checkUrl}, got ${checkRes.status}`,
    );
  }
  dout(
    'Headers:\n',
    [...checkRes.headers.entries()].map(([k, v]) => `${k}:${v}`).join('\n'),
  );
  if (checkRes.headers.get('content-type') !== 'application/json') {
    cerr(`Invalid header for ${checkUrl}`);
    throw new Error(`Unexpected ${checkUrl} content type`);
  }
  const res = await checkRes.json();
  if (!isArrayOfString(res)) {
    cerr('wrong type for res:', res);
    throw new Error(`Wrong type for ${checkUrl} result`);
  }
  if (res.length !== 1 || res[0] !== 'TeamCode') {
    cerr('wrong value for res:', res);
    throw new Error(`Wrong value for ${checkUrl} result:${res}`);
  }
  // Stop the server cleanly now that checks passed
  serverProc.kill('SIGTERM');
  await Promise.race([serverProc.exited, Bun.sleep(3_000)]);
  if (serverProc.exitCode === null) {
    serverProc.kill('SIGKILL');
  }
  killed = true;
  const [stdout, stderr] = await Promise.all([stdoutPromise, stderrPromise]);
  if (stderr.includes('Requested file not found:')) {
    throw new Error(`Unexpected static asset / API miss logged:\n${stderr}`);
  }
  if (stdout.trim()) {
    dout(`   Server stdout:\n${stdout.trim()}`);
  }
  if (stderr.trim()) {
    dout(`   Server stderr:\n${stderr.trim()}`);
  }
  success = true;
} finally {
  cout('Cleaning up process, temp directory, and tarball: Please wait...');
  if (serverProc && serverProc.exitCode === null) {
    serverProc.kill('SIGKILL');
  }
  if (!killed) {
    if (stderrPromise) {
      cerr('Server stderr:');
      cerr(await stderrPromise);
    }
    if (stdoutPromise) {
      dout('Server stdout:');
      dout(await stdoutPromise);
    }
  }
  await fs.rm(tempDir, { recursive: true, force: true });
  if (tarballPath) {
    await fs.rm(tarballPath, { force: true });
  }
}
if (success) {
  cout('✅✅✅✅✅✅✅✅✅✅✅✅✅✅✅✅✅✅✅✅✅');
  cout('✅✅✅                              ✅✅✅');
  cout('✅✅✅  Release smoke test passed!  ✅✅✅');
  cout('✅✅✅                              ✅✅✅');
  cout('✅✅✅✅✅✅✅✅✅✅✅✅✅✅✅✅✅✅✅✅✅');
} else {
  cerr('🛑🛑🛑🛑🛑🛑🛑🛑🛑🛑🛑🛑🛑🛑🛑🛑🛑🛑🛑🛑🛑');
  cerr('🛑🛑🛑                              🛑🛑🛑');
  cerr('🛑🛑🛑  Release smoke test failed!  🛑🛑🛑');
  cerr('🛑🛑🛑                              🛑🛑🛑');
  cerr('🛑🛑🛑🛑🛑🛑🛑🛑🛑🛑🛑🛑🛑🛑🛑🛑🛑🛑🛑🛑🛑');
}
