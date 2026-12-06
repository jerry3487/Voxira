/**
 * LOCAL DEVELOPMENT ONLY (imported by server.ts, never on Vercel).
 *
 * Some ISP / mobile-hotspot DNS servers cannot resolve Neon hostnames. When the
 * system resolver fails, retry via Cloudflare DNS-over-HTTPS (addressed by IP, so
 * it needs no DNS itself). TLS still verifies against the real hostname.
 */
import dns from 'node:dns';

const cache = new Map<string, string>();

async function dohLookup(hostname: string): Promise<string | null> {
  if (cache.has(hostname)) return cache.get(hostname)!;
  try {
    const res = await fetch(`https://1.1.1.1/dns-query?name=${encodeURIComponent(hostname)}&type=A`, {
      headers: { accept: 'application/dns-json' },
      signal: AbortSignal.timeout(5000),
    });
    const ip = ((await res.json()) as any).Answer?.find((a: any) => a.type === 1)?.data ?? null;
    if (ip) {
      cache.set(hostname, ip);
      console.warn(
        `[dns] System DNS could not resolve ${hostname}; using ${ip} from DNS-over-HTTPS. ` +
          'Switching your network DNS to 1.1.1.1 / 8.8.8.8 removes the need for this.',
      );
    }
    return ip;
  } catch {
    return null;
  }
}

export function installDnsFallback(): void {
  const original = dns.lookup;
  (dns as any).lookup = function patchedLookup(hostname: string, options: any, callback: any) {
    if (typeof options === 'function') {
      callback = options;
      options = {};
    }
    (original as any).call(dns, hostname, options, (err: NodeJS.ErrnoException | null, address: any, family?: number) => {
      if (!err || (err.code !== 'ENOTFOUND' && err.code !== 'EAI_AGAIN')) return callback(err, address, family);
      dohLookup(hostname).then((ip) => {
        if (!ip) return callback(err, address, family);
        if (options?.all) return callback(null, [{ address: ip, family: 4 }]);
        callback(null, ip, 4);
      });
    });
  };
}
