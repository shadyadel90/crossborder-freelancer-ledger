import type { CountryCode, RulePack } from "../rule-pack.ts";
import { EG } from "./eg.ts";
import { GB } from "./gb.ts";
import { US } from "./us.ts";

/** The first three packs, with invented rates. No app uses them. They stay for the tests of the first engine and of the dates. */
export const PACKS: Readonly<Record<CountryCode, RulePack>> = Object.freeze({ EG, GB, US });
