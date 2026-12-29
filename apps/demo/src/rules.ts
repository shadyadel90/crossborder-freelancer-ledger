import type { CountryCode } from "@ledger/domain";
import { type Rules, readRules } from "@ledger/domain/rules/browser";
import EG from "../../../packages/domain/rules/EG-2026.json" with { type: "json" };
import GB from "../../../packages/domain/rules/GB-2026.json" with { type: "json" };
import US from "../../../packages/domain/rules/US-2026.json" with { type: "json" };

/** The page has no server to ask, so it carries the files of its three countries. The other countries are in the web app. */
export const RULES: Readonly<Record<CountryCode, Rules>> = { EG: readRules(EG), GB: readRules(GB), US: readRules(US) };
export const REGIONS: Readonly<Record<CountryCode, string>> = { EG: "me-central", GB: "eu-central", US: "us-east" };
