/**
 * The Founder notice (BR-14 to BR-16). So far only the check of the address;
 * the notice itself comes with task S3.
 */

const OWN_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

/**
 * Whether the page is open on the Founder's own computer.
 * @param {{ protocol: string, hostname: string }} address
 */
export function isOwnComputer({ protocol, hostname }) {
  return protocol === "file:" || OWN_HOSTS.includes(hostname);
}
