import { Resolver } from "node:dns/promises";

import { assertPublicIp } from "./ip";
import { SecurityError } from "./errors";
import { validateUrl } from "./url";

export interface SafeAddress {
  address: string;

  family: 4;
}

export async function resolveSafeHost(
  hostname: string,
  signal: AbortSignal,
): Promise<SafeAddress[]> {
  const url = validateUrl(`https://${hostname}`);

  const resolver = new Resolver({
    timeout: 3000,
    tries: 1,
  });

  signal.throwIfAborted();
  const cancel = () => resolver.cancel();
  signal.addEventListener("abort", cancel, { once: true });
  let addresses: string[];
  try {
    addresses = await resolver.resolve4(url.hostname);
  } finally {
    signal.removeEventListener("abort", cancel);
  }

  if (addresses.length === 0) {
    throw new SecurityError("Aucune adresse DNS trouvée");
  }

  for (const address of addresses) {
    assertPublicIp(address);
  }

  return addresses.map((address) => ({
    address,
    family: 4,
  }));
}
