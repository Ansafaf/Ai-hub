import { sites } from "../config/sites.js";

export function siteDestination(id: string): string | undefined {
  return Object.hasOwn(sites, id) ? sites[id] : undefined;
}
