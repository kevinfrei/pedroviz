import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { $ } from 'bun';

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
const checkUrl = serverUrl + '/'; //api/teams'';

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

try {
  console.log(`Building ${pkg.name}@${pkg.version} with Bun...`);
  await $`bun run prod:bundle`.cwd(projectRoot);

  console.log('Packing local tgz with bun pm pack...');
  const packOutput = (
    await $`bun pm pack --destination ${tempDir}`.cwd(projectRoot).text()
  ).trim();
  const lines = packOutput.split(/\r?\n/).filter(Boolean);
  const candidate = lines.findLast((l) => l.endsWith('.tgz'))!;
  tarballPath = path.isAbsolute(candidate)
    ? candidate
    : path.join(projectRoot, candidate);
  console.log(lines);
  console.log(`   Packed: ${tarballPath}`);

  console.log('Inspecting tarball contents...');
  const tarList = await $`tar -ztvf ${tarballPath}`.text();
  if (!tarList.includes('dist/')) {
    throw new Error(
      "Tarball does not include 'dist/'. Check 'files' in package.json or .npmignore.",
    );
  }
  console.log("   Verified 'dist/' is present in tarball.");

  console.log(`Installing tarball into isolated temp dir (${tempDir})...`);
  await $`bun init -y`.cwd(tempDir).quiet();
  await $`bun add ${tarballPath}`.cwd(tempDir);

  const binName = 'pedroviz'; // match the key in your package.json "bin" field
  const binPath = path.join(tempDir, 'node_modules', '.bin', binName);

  console.log(`   Starting server via ${binPath} on port ${testPort}...`);
  serverProc = Bun.spawn([binPath, ...extraArgs], {
    cwd: tempDir,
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

  const stdoutPromise = new Response(serverProc.stdout).text();
  const stderrPromise = new Response(serverProc.stderr).text();

  const res = await waitForServer(checkUrl);
  console.log(`   GET ${checkUrl} -> ${res.status}`);
  // console.log(res);

  if (!res.ok) {
    console.log(await res.blob());
    throw new Error(
      `Expected 2xx response from ${checkUrl}, got ${res.status}`,
    );
  }

  // Optional: also verify static assets / index route
  const rootRes = await fetch(serverUrl);
  console.log(`   GET ${serverUrl}/ -> ${rootRes.status}`);
  if (!rootRes.ok) {
    throw new Error(`Expected 2xx response from /, got ${rootRes.status}`);
  }

  // Stop the server cleanly now that checks passed
  serverProc.kill('SIGTERM');
  await Promise.race([serverProc.exited, Bun.sleep(3_000)]);
  if (serverProc.exitCode === null) {
    serverProc.kill('SIGKILL');
  }

  const [stdout, stderr] = await Promise.all([stdoutPromise, stderrPromise]);
  if (stderr.includes('Requested file not found:')) {
    throw new Error(`Unexpected static asset / API miss logged:\n${stderr}`);
  }
  if (stdout.trim()) {
    console.log(`   Server stdout:\n${stdout.trim()}`);
  }

  console.log('   Release smoke test passed!');
} finally {
  console.log('Cleaning up process, temp directory, and tarball...');
  if (serverProc && serverProc.exitCode === null) {
    serverProc.kill('SIGKILL');
  }
  await fs.rm(tempDir, { recursive: true, force: true });
  if (tarballPath) {
    await fs.rm(tarballPath, { force: true });
  }
}
