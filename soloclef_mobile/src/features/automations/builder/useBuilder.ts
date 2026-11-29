// The builder's state (plan §2.6), the web's automation-builder-form.tsx:
// the form or its JSON, the errors, the account's chat-model menu for the
// Models step, and what Create or Save does:
// - creating: POST /automations, then the new automation's page;
// - editing: PATCH, then its single schedule trigger reconciled (added,
//   updated or removed), then back to its page.
// (A chat's draft is edited on its own card, automations/chat/DraftForm.)
// Edit as JSON edits the same payload the form makes; the contract schema
// (schemas.ts) checks it on submit and its issues show inline.
import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";

import { errorMessage } from "../../../lib/api/errors";
import { setBusy } from "../../../lib/busy/busy";
import {
  buildCreatePayload,
  buildScheduleTrigger,
  buildUpdatePayload,
  createEmptyForm,
  formFromAutomation,
  hydrateForm,
  validateBuilderForm,
  type BuilderForm,
  type HydratableTrigger,
} from "../lib/builderSchema";
import type { Automation } from "../model";
import { useAutomationScope, useAutomationMutations } from "../queries";
import { useChatModel } from "../../chat/chatQueries";
import { withdrawnSentence } from "../lib/automationModel";
import { automationCreateRequest, automationUpdateRequest, zodIssueList } from "../schemas";

export type BuilderMode = "form" | "json";
export type BuilderPurpose = { kind: "create" } | { kind: "edit"; automation: Automation };

/** Why the builder can't show a definition in its form (the web's wording). */
export const formNotice = (reason: string) => `This automation ${reason}, which the form can't show. Edit it as JSON below.`;

const asRecord = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

function extractTriggers(raw: unknown): HydratableTrigger[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((entry) => {
    const o = asRecord(entry);
    return { type: typeof o.type === "string" ? o.type : "", params: asRecord(o.params) };
  });
}

/** The form's JSON (what Create or Save would send), pretty. */
export function jsonOfForm(purpose: BuilderPurpose, form: BuilderForm): Record<string, unknown> {
  if (purpose.kind === "edit") return { ...buildUpdatePayload(form), status: purpose.automation.status };
  return buildCreatePayload(form);
}

/** A saved automation as its JSON for editing (the web's jsonFromAutomation). */
export function jsonOfAutomation(a: Automation): Record<string, unknown> {
  return { name: a.name, description: a.description ?? null, status: a.status, definition: a.definition };
}

/** The JSON text as the form, or why not (the web's tryJsonToForm, reading defensively). */
export function jsonToForm(purpose: BuilderPurpose, text: string): { ok: true; form: BuilderForm } | { ok: false; issues: string[]; notice?: string } {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (e) {
    return { ok: false, issues: [`JSON: ${(e as Error).message}`] };
  }
  const json = asRecord(value);
  const definition = json.definition;
  if (!definition || typeof definition !== "object") return { ok: false, issues: [], notice: "Add a definition before switching to the form" };
  const name = typeof json.name === "string" ? json.name : purpose.kind === "edit" ? purpose.automation.name : "";
  const description = typeof json.description === "string" ? json.description : null;
  const triggers = purpose.kind === "edit" ? ((purpose.automation.triggers ?? []) as HydratableTrigger[]) : extractTriggers(json.triggers);
  const h = hydrateForm(name, description, definition, triggers);
  return h.formable ? { ok: true, form: h.form } : { ok: false, issues: [], notice: `Can't show in the form: it ${h.reason}` };
}

/** The purpose from the route's params: an id to edit, or a new one. */
export function builderPurpose(automation: Automation | undefined): BuilderPurpose {
  return automation ? { kind: "edit", automation } : { kind: "create" };
}

/**
 * The errors a failed Create showed, kept only while still true of the form
 * as it is now, with today's words: each clears as it is fixed (the web
 * keeps them until the next Create). None is added before the next Create,
 * so a field not reached yet is never marked wrong while it is being filled.
 * `withdrawn` is the sentence for a chosen model the menu no longer lists.
 */
export function errorsStillTrue(shown: Record<string, string>, form: BuilderForm, withdrawn: string | null): Record<string, string> {
  const keys = Object.keys(shown);
  if (keys.length === 0) return shown;
  const now = validateBuilderForm(form);
  if (withdrawn) now.models = withdrawn;
  const out: Record<string, string> = {};
  for (const key of keys) if (now[key]) out[key] = now[key];
  return out;
}

export function useBuilder(purpose: BuilderPurpose, initialMode: BuilderMode) {
  const mutations = useAutomationMutations();
  const { accountId } = useAutomationScope();
  const chat = useChatModel({ accountId });

  const initial = useMemo(() => {
    const result = purpose.kind === "edit" ? formFromAutomation(purpose.automation) : null;
    if (purpose.kind === "edit" && result && !result.formable) {
      return { mode: "json" as BuilderMode, form: createEmptyForm(), json: JSON.stringify(jsonOfAutomation(purpose.automation), null, 2), notice: formNotice(result.reason) };
    }
    const form = result?.formable ? result.form : createEmptyForm();
    return { mode: initialMode, form, json: initialMode === "json" ? JSON.stringify(jsonOfForm(purpose, form), null, 2) : "", notice: undefined };
    // The purpose is fixed for the screen's life.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [mode, setMode] = useState<BuilderMode>(initial.mode);
  const [form, setForm] = useState<BuilderForm>(initial.form);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [rootError, setRootError] = useState<string | null>(null);
  const [jsonText, setJsonText] = useState(initial.json);
  const [jsonIssues, setJsonIssues] = useState<string[]>([]);
  const [jsonNotice, setJsonNotice] = useState<string | undefined>(initial.notice);
  const [submitting, setSubmitting] = useState(false);

  // An open builder counts as busy: no over-the-air update restarts the app under it (plan §7).
  useEffect(() => {
    setBusy("automation-builder", true);
    return () => setBusy("automation-builder", false);
  }, []);

  // A chosen model the proxy has stopped offering would be refused on save: said before sending, never swapped for another.
  const withdrawn = withdrawnSentence(chat.choice, form.models.chat);

  const patchForm = (patch: Partial<BuilderForm>) => setForm((prev) => ({ ...prev, ...patch }));
  // The errors of the last Create still true of the form as it is now: each goes as it is fixed.
  const shownErrors = useMemo(() => errorsStillTrue(errors, form, withdrawn), [errors, form, withdrawn]);

  const switchToJson = () => {
    setJsonText(JSON.stringify(jsonOfForm(purpose, form), null, 2));
    setJsonIssues([]);
    setJsonNotice(undefined);
    setMode("json");
  };
  const switchToForm = () => {
    const result = jsonToForm(purpose, jsonText);
    if (result.ok) {
      setForm(result.form);
      setErrors({});
      setRootError(null);
      setMode("form");
      return;
    }
    setJsonIssues(result.issues);
    setJsonNotice(result.notice);
  };
  const formatJson = () => {
    try {
      setJsonText(JSON.stringify(JSON.parse(jsonText), null, 2));
      setJsonIssues([]);
    } catch (e) {
      setJsonIssues([`JSON: ${(e as Error).message}`]);
    }
  };

  const landOn = (id: number) => router.dismissTo({ pathname: "/automation/[id]", params: { id: String(id) } });

  const submitForm = async (): Promise<Record<string, string> | null> => {
    setRootError(null);
    const next = validateBuilderForm(form);
    if (withdrawn) next.models = withdrawn;
    if (Object.keys(next).length) {
      setErrors(next);
      return next;
    }
    setErrors({});
    setSubmitting(true);
    try {
      if (purpose.kind === "edit") {
        const parsed = automationUpdateRequest.safeParse(buildUpdatePayload(form));
        if (!parsed.success) return setRoot(zodIssueList(parsed.error).join("; "));
        const a = purpose.automation;
        await mutations.update.mutateAsync({ id: a.id, body: parsed.data });
        await reconcileTriggers(a);
        landOn(a.id);
      } else {
        const parsed = automationCreateRequest.safeParse(buildCreatePayload(form));
        if (!parsed.success) return setRoot(zodIssueList(parsed.error).join("; "));
        const created = await mutations.create.mutateAsync(parsed.data);
        landOn(created.id);
      }
    } catch (e) {
      setRootError(errorMessage(e, "Submit failed"));
    } finally {
      setSubmitting(false);
    }
    return null;
  };

  const setRoot = (message: string) => {
    setRootError(message);
    return { _root: message };
  };

  /**
   * The edited automation's one schedule trigger, made to match the form (the
   * web's reconcileTriggers), after the automation itself is saved. Quiet:
   * the save's toast, "Automation updated", is the one the person reads.
   */
  const reconcileTriggers = async (a: Automation) => {
    const desired = buildScheduleTrigger(form);
    const existing = (a.triggers ?? [])[0];
    if (!existing && desired) await mutations.addTrigger.mutateAsync({ id: a.id, body: desired, quiet: true });
    else if (existing && !desired) await mutations.removeTrigger.mutateAsync({ id: a.id, triggerId: existing.id, quiet: true });
    else if (existing && desired) await mutations.updateTrigger.mutateAsync({ id: a.id, triggerId: existing.id, body: { params: desired.params, enabled: desired.enabled }, quiet: true });
  };

  const submitJson = async () => {
    setJsonIssues([]);
    let value: unknown;
    try {
      value = JSON.parse(jsonText);
    } catch (e) {
      setJsonIssues([`JSON: ${(e as Error).message}`]);
      return;
    }
    setSubmitting(true);
    try {
      if (purpose.kind === "edit") {
        const parsed = automationUpdateRequest.safeParse(value);
        if (!parsed.success) return setJsonIssues(zodIssueList(parsed.error));
        await mutations.update.mutateAsync({ id: purpose.automation.id, body: parsed.data });
        landOn(purpose.automation.id);
      } else {
        const parsed = automationCreateRequest.safeParse({ ...asRecord(value) });
        if (!parsed.success) return setJsonIssues(zodIssueList(parsed.error));
        const created = await mutations.create.mutateAsync(parsed.data);
        landOn(created.id);
      }
    } catch (e) {
      setJsonIssues([errorMessage(e, "Submit failed")]);
    } finally {
      setSubmitting(false);
    }
  };

  return {
    mode,
    form,
    errors: shownErrors,
    rootError,
    jsonText,
    setJsonText,
    jsonIssues,
    jsonNotice,
    submitting,
    chatModel: chat.choice,
    chatModelLoading: chat.loading,
    patchForm,
    switchToJson,
    switchToForm,
    formatJson,
    submitForm,
    submitJson,
    submitLabel: purpose.kind === "edit" ? "Save changes" : "Create automation",
  };
}
