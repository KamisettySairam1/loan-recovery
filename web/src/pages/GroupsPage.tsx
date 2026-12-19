import { useEffect, useState, type FormEvent } from "react";
import { DataTable } from "../components/ui/DataTable";
import { FormField } from "../components/ui/FormField";
import { FormPanel } from "../components/ui/FormPanel";
import { PageStatus } from "../components/ui/PageStatus";
import { useSession } from "../app/SessionContext";
import { createGroup, listGroups } from "../features/groups/api";
import { groupColumns, groupPage } from "../features/groups/metadata";
import type { FinancialGroup, GroupInput } from "../features/groups/types";

const initialForm: GroupInput = {
  name: "",
  purpose: "",
  settlement_due: null,
};

const formMetadata = {
  nameLabel: "Group name",
  nameHelp: "Choose a name members will recognize.",
  purposeLabel: "Purpose",
  purposeHelp: "Describe what this group is for.",
  settlementDateLabel: "Next settlement date",
  settlementDateHelp: "Optional date for the next planned settlement.",
};

export function GroupsPage() {
  const { csrfToken } = useSession();
  const [groups, setGroups] = useState<FinancialGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState<GroupInput>(initialForm);

  async function load(signal?: AbortSignal) {
    setLoading(true);
    setError(null);
    try {
      setGroups(await listGroups(signal));
    } catch (requestError) {
      if (!signal?.aborted) setError(requestError instanceof Error ? requestError.message : "Groups could not be loaded.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const createdGroup = await createGroup(
        { ...form, settlement_due: form.settlement_due || null },
        csrfToken,
      );
      setGroups((current) => [...current, createdGroup].sort(
        (first, second) => first.name.localeCompare(second.name),
      ));
      setForm(initialForm);
      setShowForm(false);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Group could not be saved.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <section className="page-heading">
        <div>
          <p className="eyebrow">{groupPage.eyebrow}</p>
          <h1>{groupPage.title}</h1>
          <p className="welcome-copy">{groupPage.description}</p>
        </div>
        <button className="primary-button page-action" type="button" onClick={() => setShowForm((current) => !current)}>
          <span aria-hidden="true">+</span> {showForm ? "Close" : groupPage.createLabel}
        </button>
      </section>

      {error && !loading && <PageStatus loading={false} error={error} onRetry={() => void load()} />}

      {showForm && (
        <FormPanel
          title={groupPage.formTitle}
          description={groupPage.formDescription}
          submitLabel={groupPage.createLabel}
          submitting={submitting}
          onSubmit={submit}
          onCancel={() => setShowForm(false)}
        >
          <FormField
            id="group-name"
            label={formMetadata.nameLabel}
            tooltip={formMetadata.nameHelp}
            value={form.name}
            maxLength={100}
            onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
            required
          />
          <FormField
            id="group-purpose"
            label={formMetadata.purposeLabel}
            tooltip={formMetadata.purposeHelp}
            value={form.purpose}
            maxLength={240}
            onChange={(event) => setForm((current) => ({ ...current, purpose: event.target.value }))}
          />
          <FormField
            id="group-settlement-date"
            label={formMetadata.settlementDateLabel}
            tooltip={formMetadata.settlementDateHelp}
            type="date"
            value={form.settlement_due ?? ""}
            onChange={(event) => setForm((current) => ({ ...current, settlement_due: event.target.value || null }))}
          />
        </FormPanel>
      )}

      <section className="panel data-panel">
        <div className="panel-heading data-panel-heading">
          <div><h2>Financial groups</h2><p>{groups.length} groups</p></div>
        </div>
        <PageStatus loading={loading} error={null} />
        {!loading && !error && (
          <DataTable
            columns={groupColumns}
            rows={groups}
            getRowKey={(group) => group.id}
            emptyTitle={groupPage.emptyTitle}
            emptyDescription={groupPage.emptyDescription}
          />
        )}
      </section>
    </>
  );
}
