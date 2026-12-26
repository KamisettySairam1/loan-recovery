import { useEffect, useState, type FormEvent } from "react";
import { DataTable } from "../components/ui/DataTable";
import { RowActionMenu, type RowMenuAction } from "../components/ui/RowActionMenu";
import { FormField } from "../components/ui/FormField";
import { FormPanel } from "../components/ui/FormPanel";
import { LifecycleFilterControls } from "../components/ui/LifecycleControls";
import { PageStatus } from "../components/ui/PageStatus";
import { useCustomAlert } from "../components/ui/CustomAlertService";
import { useConfirmDialog } from "../components/ui/ConfirmDialogService";
import { useFeatureConfig } from "../app/FeatureConfigContext";
import { useSession } from "../app/SessionContext";
import {
  createGroup,
  deleteGroup,
  listGroups,
  updateGroup,
} from "../features/groups/api";
import { groupColumns, groupPage } from "../features/groups/metadata";
import type { FinancialGroup, GroupInput } from "../features/groups/types";
import {
  filterLifecycleRecords,
  replaceVersion,
  type LifecycleFilters,
  type LifecyclePatch,
} from "../shared/lifecycle";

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
  const { getMeta } = useFeatureConfig();
  const meta = getMeta("groups");
  const { showAlert } = useCustomAlert();
  const { confirm } = useConfirmDialog();
  const [groups, setGroups] = useState<FinancialGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState<GroupInput>(initialForm);
  const [filters, setFilters] = useState<LifecycleFilters>({
    active: "active",
    current: "current",
  });
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function load(signal?: AbortSignal) {
    setLoading(true);
    setLoadError(null);
    try {
      setGroups(await listGroups(signal));
    } catch (requestError) {
      if (!signal?.aborted) setLoadError(requestError instanceof Error ? requestError.message : "Groups could not be loaded.");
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
      showAlert("Group added successfully.");
    } catch (requestError) {
      showAlert(requestError instanceof Error ? requestError.message : "Group could not be saved.", "error");
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleLifecycle(group: FinancialGroup, patch: LifecyclePatch) {
    setUpdatingId(group.id);
    try {
      const updated = await updateGroup(group.id, patch, csrfToken);
      setGroups((current) => replaceVersion(current, group, updated));
      showAlert("Group status updated successfully.");
    } catch (requestError) {
      showAlert(requestError instanceof Error ? requestError.message : "Group status could not be updated.", "error");
    } finally {
      setUpdatingId(null);
    }
  }

  async function removeGroup(group: FinancialGroup) {
    const confirmed = await confirm({
      title: "Delete group?",
      message: `Remove "${group.name}" from your active groups?`,
      confirmLabel: "Delete group",
    });
    if (!confirmed) return;
    setDeletingId(group.id);
    try {
      await deleteGroup(group.id, csrfToken);
      setGroups((current) => current.filter((item) => item.id !== group.id));
      showAlert("Group deleted successfully.");
    } catch (requestError) {
      showAlert(requestError instanceof Error ? requestError.message : "Group could not be removed.", "error");
    } finally {
      setDeletingId(null);
    }
  }

  const visibleGroups = filterLifecycleRecords(groups, filters);

  return (
    <>
      <section className="page-heading">
        <div>
          <p className="eyebrow">{String(meta.eyebrow || groupPage.eyebrow)}</p>
          <h1>{String(meta.title || groupPage.title)}</h1>
          <p className="welcome-copy">{String(meta.subtitle || meta.description || groupPage.description)}</p>
        </div>
        {!showForm && (
          <button className="primary-button page-action" type="button" onClick={() => setShowForm(true)}>
            <span aria-hidden="true">+</span> {String(meta.create_label || groupPage.createLabel)}
          </button>
        )}
      </section>

      {loadError && !loading && <PageStatus loading={false} error={loadError} onRetry={() => void load()} />}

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
          <div><h2>Financial groups</h2><p>{visibleGroups.length} of {groups.length} groups</p></div>
        </div>
        <LifecycleFilterControls filters={filters} onChange={setFilters} />
        <PageStatus loading={loading} error={null} />
        {!loading && !loadError && (
          <DataTable
            columns={groupColumns}
            rows={visibleGroups}
            getRowKey={(group) => group.id}
            emptyTitle={groupPage.emptyTitle}
            emptyDescription={groupPage.emptyDescription}
            actions={{
              label: "Actions",
              render: (group) => {
                if (!group.can_manage) return null;
                const isBusy = updatingId !== null || deletingId !== null;
                const canToggle = group.is_latest_version && !(group.is_active && !group.is_current);
                const canRemove = group.is_latest_version && (group.is_current || !group.is_active);
                const menuItems: RowMenuAction[] = [];
                if (canToggle) {
                  menuItems.push({
                    key: "toggle",
                    label: group.is_active ? "Disable" : "Enable",
                    icon: group.is_active ? "pause" : "play",
                    tone: group.is_active ? "default" : "success",
                    disabled: isBusy,
                    onClick: () => void toggleLifecycle(group, { is_active: !group.is_active }),
                  });
                }
                if (canRemove) {
                  menuItems.push({
                    key: "remove",
                    label: deletingId === group.id ? "Removing…" : "Remove",
                    icon: "trash",
                    tone: "danger",
                    dividerBefore: menuItems.length > 0,
                    disabled: isBusy,
                    onClick: () => void removeGroup(group),
                  });
                }
                return (
                  <div className="row-actions">
                    <RowActionMenu
                      items={menuItems}
                      ariaLabel={`More actions for ${group.name}`}
                    />
                  </div>
                );
              },
            }}
          />
        )}
      </section>
    </>
  );
}
