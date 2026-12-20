import { useCallback, useEffect, useState, type Dispatch, type FormEvent, type ReactNode, type SetStateAction } from "react";
import { useSession } from "../../../app/SessionContext";
import { DataTable, type DataColumn } from "../../../components/ui/DataTable";
import { FormPanel } from "../../../components/ui/FormPanel";
import { PageStatus } from "../../../components/ui/PageStatus";
import {
  LifecycleFilterControls,
  LifecycleRowActions,
} from "../../../components/ui/LifecycleControls";
import { personalFinancePage } from "../metadata";
import {
  filterLifecycleRecords,
  replaceVersion,
  type LifecycleFilters,
  type IdentifiedLifecycleRecord,
  type LifecyclePatch,
} from "../../../shared/lifecycle";

type IdentifiedRecord = IdentifiedLifecycleRecord & { id: string };

type FinanceRecordManagerProps<
  RecordType extends IdentifiedRecord,
  Input extends object,
> = {
  title: string;
  recordLabel: string;
  description: string;
  emptyTitle: string;
  emptyDescription: string;
  columns: DataColumn<RecordType>[];
  initialForm: Input;
  listRecords: (signal?: AbortSignal) => Promise<RecordType[]>;
  createRecord: (input: Input, csrfToken: string) => Promise<RecordType>;
  updateRecord: (
    id: string,
    input: Input | LifecyclePatch,
    csrfToken: string,
  ) => Promise<RecordType>;
  deleteRecord: (id: string, csrfToken: string) => Promise<void>;
  getFormValue: (record: RecordType) => Input;
  getRecordName: (record: RecordType) => string;
  renderFields: (
    form: Input,
    setForm: Dispatch<SetStateAction<Input>>,
  ) => ReactNode;
};

function copyInput<Input>(input: Input): Input {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return input;
  }
  return { ...input };
}

export function FinanceRecordManager<
  RecordType extends IdentifiedRecord,
  Input extends object,
>({
  title,
  recordLabel,
  description,
  emptyTitle,
  emptyDescription,
  columns,
  initialForm,
  listRecords,
  createRecord,
  updateRecord,
  deleteRecord,
  getFormValue,
  getRecordName,
  renderFields,
}: FinanceRecordManagerProps<RecordType, Input>) {
  const { csrfToken } = useSession();
  const [records, setRecords] = useState<RecordType[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editingRecord, setEditingRecord] = useState<RecordType | null>(null);
  const [form, setForm] = useState<Input>(() => copyInput(initialForm));
  const [filters, setFilters] = useState<LifecycleFilters>({
    active: "active",
    current: "current",
  });
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setLoadError(null);
    try {
      setRecords(await listRecords(signal));
    } catch (requestError) {
      if (!signal?.aborted) {
        setLoadError(
          requestError instanceof Error
            ? requestError.message
            : "Your finance records could not be loaded.",
        );
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [listRecords]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  function closeForm() {
    setShowForm(false);
    setEditingRecord(null);
    setForm(copyInput(initialForm));
    setActionError(null);
  }

  function openCreateForm() {
    setForm(copyInput(initialForm));
    setEditingRecord(null);
    setActionError(null);
    setSuccessMessage(null);
    setShowForm(true);
  }

  function beginEdit(record: RecordType) {
    setForm(getFormValue(record));
    setEditingRecord(record);
    setActionError(null);
    setSuccessMessage(null);
    setShowForm(true);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setActionError(null);
    setSuccessMessage(null);
    try {
      const saved = editingRecord
        ? await updateRecord(editingRecord.id, form, csrfToken)
        : await createRecord(form, csrfToken);
      setRecords((current) =>
        editingRecord
          ? replaceVersion(current, editingRecord, saved)
          : [saved, ...current],
      );
      setSuccessMessage(
        editingRecord
          ? personalFinancePage.updatedMessage
          : personalFinancePage.savedMessage,
      );
      closeForm();
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : "Your finance record could not be saved.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function remove(record: RecordType) {
    if (!window.confirm(personalFinancePage.deleteConfirmation(getRecordName(record)))) {
      return;
    }
    setDeletingId(record.id);
    setActionError(null);
    setSuccessMessage(null);
    try {
      await deleteRecord(record.id, csrfToken);
      setRecords((current) => current.filter((item) => item.id !== record.id));
      if (editingRecord?.id === record.id) closeForm();
      setSuccessMessage(personalFinancePage.deletedMessage);
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : "Your finance record could not be removed.",
      );
    } finally {
      setDeletingId(null);
    }
  }

  async function toggleLifecycle(record: RecordType, patch: LifecyclePatch) {
    setUpdatingId(record.id);
    setActionError(null);
    setSuccessMessage(null);
    try {
      const saved = await updateRecord(record.id, patch, csrfToken);
      setRecords((current) => replaceVersion(current, record, saved));
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : "The record status could not be updated.",
      );
    } finally {
      setUpdatingId(null);
    }
  }

  const visibleRecords = filterLifecycleRecords(records, filters);

  return (
    <>
      <section className="page-heading finance-section-heading">
        <div>
          <h2>{title}</h2>
          <p className="welcome-copy">{description}</p>
        </div>
        <button
          className="primary-button page-action"
          type="button"
          onClick={showForm ? closeForm : openCreateForm}
        >
          <span aria-hidden="true">{showForm ? "×" : "+"}</span>
          {showForm ? personalFinancePage.closeLabel : personalFinancePage.createLabel}
        </button>
      </section>

      {loadError && !loading && (
        <PageStatus loading={false} error={loadError} onRetry={() => void load()} />
      )}
      {actionError && <p className="inline-alert" role="alert">{actionError}</p>}
      {successMessage && (
        <p className="success-message" role="status" aria-live="polite">
          {successMessage}
        </p>
      )}

      {showForm && (
        <FormPanel
          title={editingRecord ? `Edit ${recordLabel}` : `Add ${recordLabel}`}
          description={description}
          submitLabel={personalFinancePage.saveLabel}
          submitting={submitting}
          onSubmit={submit}
          onCancel={closeForm}
        >
          {renderFields(form, setForm)}
        </FormPanel>
      )}

      <section className="panel data-panel">
        <div className="panel-heading data-panel-heading">
          <div><h2>{title}</h2><p>{visibleRecords.length} of {records.length} recorded</p></div>
        </div>
        <LifecycleFilterControls filters={filters} onChange={setFilters} />
        <PageStatus loading={loading} error={null} />
        {!loading && !loadError && (
          <DataTable
            columns={columns}
            rows={visibleRecords}
            getRowKey={(record) => record.id}
            emptyTitle={emptyTitle}
            emptyDescription={emptyDescription}
            actions={{
              label: personalFinancePage.actionsLabel,
              render: (record) => (
                <div className="row-actions">
                  <LifecycleRowActions
                    record={record}
                    disabled={updatingId !== null || deletingId !== null}
                    onToggle={(patch) => void toggleLifecycle(record, patch)}
                  />
                  {record.is_active && record.is_current && (
                    <button
                      className="row-action-button"
                      type="button"
                      aria-label={`${personalFinancePage.editLabel} ${getRecordName(record)}`}
                      onClick={() => beginEdit(record)}
                      disabled={deletingId !== null || updatingId !== null}
                    >
                      {personalFinancePage.editLabel}
                    </button>
                  )}
                  {record.is_latest_version &&
                    (record.is_current || !record.is_active) && (
                    <button
                      className="row-action-button delete"
                      type="button"
                      aria-label={`${personalFinancePage.deleteLabel} ${getRecordName(record)}`}
                      onClick={() => void remove(record)}
                      disabled={deletingId !== null || updatingId !== null}
                    >
                      {deletingId === record.id ? "Removing…" : personalFinancePage.deleteLabel}
                    </button>
                  )}
                </div>
              ),
            }}
          />
        )}
      </section>
    </>
  );
}
