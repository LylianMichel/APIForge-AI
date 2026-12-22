import ipaddr from "ipaddr.js";

import { SecurityError } from "./errors";

export function isPublicIp(address: string): boolean {
  try {
    const ip = ipaddr.parse(address);

    // Première version : IPv4 uniquement
    if (ip.kind() !== "ipv4") {
      return false;
    }

    if (ip.range() !== "unicast") {
      return false;
    }

    const blockedRanges = [
      "0.0.0.0/8",
      "10.0.0.0/8",
      "100.64.0.0/10",
      "127.0.0.0/8",
      "169.254.0.0/16",
      "172.16.0.0/12",
      "192.0.0.0/24",
      "192.0.2.0/24",
      "192.88.99.0/24",
      "192.168.0.0/16",
      "198.18.0.0/15",
      "198.51.100.0/24",
      "203.0.113.0/24",
      "224.0.0.0/4",
      "240.0.0.0/4",
    ];

    const ipv4 = ip as ipaddr.IPv4;

    return !blockedRanges.some((range) => {
      const [network, prefix] = ipaddr.IPv4.parseCIDR(range);

      return ipv4.match(network, prefix);
    });
  } catch {
    return false;
  }
}

export function assertPublicIp(address: string): void {
  if (!isPublicIp(address)) {
    throw new SecurityError(`Adresse IP interdite : ${address}`);
  }
}
