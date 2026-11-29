// Which parser reads an upload, as the website decides it
// (soloclef_web/lib/etl/parser-choice.ts): the four parsers the server's
// /etl/capabilities lists (local, Datalab, LlamaParse, Unstructured), each
// configured or not and with the files it reads, the server's default by
// name, and which parser an upload sends (internal/parserchoice).
import { known, plainWords } from "../../lib/api/openEnum";
import { fileExtension } from "../../lib/files/bytes";
import type { DocumentParser, EtlCapabilities, ParserCapability } from "./api";

export type { DocumentParser, EtlCapabilities };

/** What the upload page offers for one parser. */
export interface ParserOption {
  parser: DocumentParser;
  available: boolean;
  /** The server's token ("not_configured") when unavailable, else null. */
  unavailableReason: string | null;
}

export interface ParserChoice {
  /** All four parsers, in the server's order; empty until capabilities arrive. */
  options: ParserOption[];
  /**
   * The parser to send, or undefined when there is none to send yet: the
   * capabilities have not arrived, or the one that would apply cannot run
   * here. An upload with no parser to send must not be started.
   */
  effectiveParser: DocumentParser | undefined;
}

function toOption(capability: ParserCapability): ParserOption {
  return { parser: capability.parser, available: capability.available, unavailableReason: capability.available ? null : capability.unavailable_reason };
}

/**
 * The parser a file will be read by: the server's default unless the person
 * picked another, and never a different one on its own. A pick (or a
 * default) that is not configured gives no parser at all, and the page asks
 * for one that is: quietly sending a file to another service than the one
 * named would be choosing where someone's document goes for them.
 */
export function resolveParserChoice(capabilities: EtlCapabilities | undefined, selected: DocumentParser | undefined): ParserChoice {
  if (!capabilities) return { options: [], effectiveParser: undefined };
  const options = capabilities.parsers.map(toOption);
  const wanted = selected ?? capabilities.default_parser;
  const runnable = options.some((option) => option.parser === wanted && option.available);
  return { options, effectiveParser: runnable ? wanted : undefined };
}

/**
 * Every extension an upload can carry to `parser`: the parser's own document
 * types and the ones the server reads itself whatever was chosen, and, with
 * the vision switch on, the pictures the vision model describes (only when
 * the server would take the switch). Lower-case, with the leading dot.
 */
export function acceptedExtensions(capabilities: EtlCapabilities, parser: DocumentParser | undefined, options: { visionRequested: boolean }): Set<string> {
  const chosen = capabilities.parsers.find((capability) => capability.parser === parser);
  const { plaintext, direct_convert } = capabilities.always_handled;
  const pictures = options.visionRequested && capabilities.vision_available ? capabilities.picture_extensions : [];
  return new Set([...(chosen?.available ? chosen.document_extensions : []), ...plaintext, ...direct_convert, ...pictures].map((ext) => ext.toLowerCase()));
}

export { fileExtension };

/** The website's words for each parser (messages/en.json, upload_documents). */
export const PARSER_NAMES: Record<DocumentParser, string> = { local: "Local", datalab: "Datalab", llamaparse: "LlamaParse", unstructured: "Unstructured" };

/** A parser's name; one the server offers that this build has no name for is its own id in plain words. */
export function parserLabel(parser: string): string {
  return known(PARSER_NAMES, parser) ?? plainWords(parser);
}

export const PARSER_DESCRIPTIONS: Record<DocumentParser, string> = {
  local: "Reads the file on this server, with its layout, tables and headings. Scans without a text layer are refused. The file stays here.",
  datalab: "Sends the file to Datalab for a closer read of tables, equations and scans.",
  llamaparse: "Sends the file to LlamaParse for a closer read of tables, figures and scans.",
  unstructured: "Sends the file to Unstructured, which reads the widest range of office formats.",
};

export function unavailableReasonText(reason: string | null): string {
  return reason === "not_configured" ? "Not configured on this server" : "Unavailable on this server";
}

/** The parser's name for a line like "Read with Local" (the default's when none was picked). */
export function parserName(parser: DocumentParser | undefined, capabilities: EtlCapabilities | undefined): string {
  const named = parser ?? capabilities?.default_parser;
  return named ? parserLabel(named) : "the server's parser";
}
