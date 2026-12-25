import { useState } from "react";
import { useFeatureConfig } from "../app/FeatureConfigContext";
import { ComboField, FormField, SelectField } from "../components/ui/FormField";
import { FinanceRecordManager } from "../features/personal-finance/components/FinanceRecordManager";
import * as financeApi from "../features/personal-finance/api";
import {
  assetColumns,
  assetTypeOptions,
  budgetColumns,
  financeEmptyStates,
  financeFormMetadata,
  financeSections,
  goalColumns,
  goalStatusOptions,
  liabilityColumns,
  liabilityTypeOptions,
  personalFinancePage,
  type FinanceSectionId,
} from "../features/personal-finance/metadata";
import { transactionCategoryOptions } from "../features/transactions/metadata";
import type {
  FinancialAsset,
  FinancialAssetInput,
  FinancialGoal,
  FinancialGoalInput,
  FinancialLiability,
  FinancialLiabilityInput,
  GoalStatus,
  MonthlyBudget,
  MonthlyBudgetInput,
} from "../features/personal-finance/types";

const today = new Date();
const initialAsset: FinancialAssetInput = {
  name: "",
  asset_type: "bank",
  value: "",
  as_of_date: today.toISOString().slice(0, 10),
  description: "",
};

const initialLiability: FinancialLiabilityInput = {
  name: "",
  liability_type: "personal_loan",
  outstanding_amount: "",
  due_date: "",
  description: "",
};

const initialBudget: MonthlyBudgetInput = {
  month: `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`,
  category: "daily-spending",
  limit_amount: "",
};

const initialGoal: FinancialGoalInput = {
  name: "",
  target_amount: "",
  current_amount: "0.00",
  target_date: "",
  status: "active",
  description: "",
};

const assetNotes = "Record assets not already included in your account balances.";
const liabilityNotes = "Avoid duplicating amounts already tracked in the Loans page.";

export function PersonalFinancePage() {
  const { getMeta } = useFeatureConfig();
  const meta = getMeta("finance");
  const [activeSection, setActiveSection] = useState<FinanceSectionId>("assets");
  const emptyState = financeEmptyStates[activeSection];
  const section = financeSections.find((item) => item.id === activeSection) ?? financeSections[0];

  return (
    <>
      <section className="page-heading">
        <div>
          <p className="eyebrow">{String(meta.eyebrow || personalFinancePage.eyebrow)}</p>
          <h1>{String(meta.title || personalFinancePage.title)}</h1>
          <p className="welcome-copy">{String(meta.subtitle || meta.description || personalFinancePage.description)}</p>
        </div>
      </section>

      <p className="finance-page-note">
        <span className="finance-page-note-icon" aria-hidden="true">i</span>
        <span>{personalFinancePage.note}</span>
      </p>

      <nav className="finance-section-tabs" aria-label="Personal finance sections" role="tablist">
        {financeSections.map((item) => (
          <button
            className={`finance-section-tab${activeSection === item.id ? " active" : ""}`}
            type="button"
            role="tab"
            id={`finance-tab-${item.id}`}
            aria-selected={activeSection === item.id}
            aria-controls="finance-section-panel"
            key={item.id}
            onClick={() => setActiveSection(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      <div
        id="finance-section-panel"
        className="finance-section-panel"
        role="tabpanel"
        aria-labelledby={`finance-tab-${activeSection}`}
        tabIndex={0}
      >
        {activeSection === "assets" && (
          <FinanceRecordManager<FinancialAsset, FinancialAssetInput>
            title="Assets"
            recordLabel="asset"
            description={assetNotes}
            emptyTitle={emptyState.title}
            emptyDescription={emptyState.description}
            columns={assetColumns}
            initialForm={initialAsset}
            listRecords={financeApi.listAssets}
            createRecord={financeApi.createAsset}
            updateRecord={financeApi.updateAsset}
            deleteRecord={financeApi.deleteAsset}
            getFormValue={(record) => ({
              name: record.name,
              asset_type: record.asset_type,
              value: record.value,
              as_of_date: record.as_of_date,
              description: record.description,
            })}
            getRecordName={(record) => record.name}
            renderFields={(form, setForm) => (
              <>
                <FormField
                  id="asset-name"
                  label={financeFormMetadata.nameLabel}
                  value={form.name}
                  maxLength={100}
                  onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                  required
                />
                <ComboField
                  id="asset-type"
                  label={`${financeFormMetadata.assetTypeLabel} (pick or type custom)`}
                  suggestions={assetTypeOptions}
                  value={form.asset_type}
                  maxLength={40}
                  placeholder="e.g. stocks, gold, crypto, nps, vehicle…"
                  onChange={(asset_type) => setForm((current) => ({ ...current, asset_type }))}
                  required
                />
                <FormField
                  id="asset-value"
                  label={financeFormMetadata.assetValueLabel}
                  tooltip={financeFormMetadata.assetValueTooltip}
                  type="text"
                  inputMode="decimal"
                  pattern={financeFormMetadata.amountPattern}
                  placeholder={financeFormMetadata.amountPlaceholder}
                  value={form.value}
                  onChange={(event) => setForm((current) => ({ ...current, value: event.target.value }))}
                  required
                />
                <FormField
                  id="asset-date"
                  label={financeFormMetadata.assetDateLabel}
                  type="date"
                  value={form.as_of_date}
                  onChange={(event) => setForm((current) => ({ ...current, as_of_date: event.target.value }))}
                  required
                />
                <FormField
                  id="asset-description"
                  label={financeFormMetadata.descriptionLabel}
                  value={form.description}
                  maxLength={240}
                  onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))}
                />
              </>
            )}
          />
        )}

        {activeSection === "liabilities" && (
          <FinanceRecordManager<FinancialLiability, FinancialLiabilityInput>
            title="Liabilities"
            recordLabel="liability"
            description={liabilityNotes}
            emptyTitle={emptyState.title}
            emptyDescription={emptyState.description}
            columns={liabilityColumns}
            initialForm={initialLiability}
            listRecords={financeApi.listLiabilities}
            createRecord={financeApi.createLiability}
            updateRecord={financeApi.updateLiability}
            deleteRecord={financeApi.deleteLiability}
            getFormValue={(record) => ({
              name: record.name,
              liability_type: record.liability_type,
              outstanding_amount: record.outstanding_amount,
              due_date: record.due_date ?? "",
              description: record.description,
            })}
            getRecordName={(record) => record.name}
            renderFields={(form, setForm) => (
              <>
                <FormField
                  id="liability-name"
                  label={financeFormMetadata.nameLabel}
                  value={form.name}
                  maxLength={100}
                  onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                  required
                />
                <ComboField
                  id="liability-type"
                  label={`${financeFormMetadata.liabilityTypeLabel} (pick or type custom)`}
                  suggestions={liabilityTypeOptions}
                  value={form.liability_type}
                  maxLength={40}
                  placeholder="e.g. home_loan, credit_card, education_loan…"
                  onChange={(liability_type) => setForm((current) => ({ ...current, liability_type }))}
                  required
                />
                <FormField
                  id="liability-amount"
                  label={financeFormMetadata.liabilityAmountLabel}
                  tooltip={financeFormMetadata.liabilityAmountTooltip}
                  type="text"
                  inputMode="decimal"
                  pattern={financeFormMetadata.amountPattern}
                  placeholder={financeFormMetadata.amountPlaceholder}
                  value={form.outstanding_amount}
                  onChange={(event) => setForm((current) => ({ ...current, outstanding_amount: event.target.value }))}
                  required
                />
                <FormField
                  id="liability-date"
                  label={financeFormMetadata.dueDateLabel}
                  type="date"
                  value={form.due_date}
                  onChange={(event) => setForm((current) => ({ ...current, due_date: event.target.value }))}
                />
                <FormField
                  id="liability-description"
                  label={financeFormMetadata.descriptionLabel}
                  value={form.description}
                  maxLength={240}
                  onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))}
                />
              </>
            )}
          />
        )}

        {activeSection === "budgets" && (
          <FinanceRecordManager<MonthlyBudget, MonthlyBudgetInput>
            title="Budgets"
            recordLabel="monthly budget"
            description={section.description}
            emptyTitle={emptyState.title}
            emptyDescription={emptyState.description}
            columns={budgetColumns}
            initialForm={initialBudget}
            listRecords={financeApi.listBudgets}
            createRecord={financeApi.createBudget}
            updateRecord={financeApi.updateBudget}
            deleteRecord={financeApi.deleteBudget}
            getFormValue={(record) => ({
              month: record.month.slice(0, 7),
              category: record.category,
              limit_amount: record.limit_amount,
            })}
            getRecordName={(record) => `${record.category} ${record.month.slice(0, 7)}`}
            renderFields={(form, setForm) => (
              <>
                <FormField
                  id="budget-month"
                  label={financeFormMetadata.budgetMonthLabel}
                  type="month"
                  value={form.month}
                  onChange={(event) => setForm((current) => ({ ...current, month: event.target.value }))}
                  required
                />
                <ComboField
                  id="budget-category"
                  label={`${financeFormMetadata.budgetCategoryLabel} (pick or type custom)`}
                  tooltip={financeFormMetadata.budgetCategoryTooltip}
                  suggestions={transactionCategoryOptions}
                  value={form.category}
                  maxLength={64}
                  placeholder="e.g. food, travel, subscriptions…"
                  onChange={(category) => setForm((current) => ({ ...current, category }))}
                  required
                />
                <FormField
                  id="budget-limit"
                  label={financeFormMetadata.budgetLimitLabel}
                  type="text"
                  inputMode="decimal"
                  pattern={financeFormMetadata.amountPattern}
                  placeholder={financeFormMetadata.amountPlaceholder}
                  value={form.limit_amount}
                  onChange={(event) => setForm((current) => ({ ...current, limit_amount: event.target.value }))}
                  required
                />
              </>
            )}
          />
        )}

        {activeSection === "goals" && (
          <FinanceRecordManager<FinancialGoal, FinancialGoalInput>
            title="Savings goals"
            recordLabel="savings goal"
            description={section.description}
            emptyTitle={emptyState.title}
            emptyDescription={emptyState.description}
            columns={goalColumns}
            initialForm={initialGoal}
            listRecords={financeApi.listGoals}
            createRecord={financeApi.createGoal}
            updateRecord={financeApi.updateGoal}
            deleteRecord={financeApi.deleteGoal}
            getFormValue={(record) => ({
              name: record.name,
              target_amount: record.target_amount,
              current_amount: record.current_amount,
              target_date: record.target_date ?? "",
              status: record.status,
              description: record.description,
            })}
            getRecordName={(record) => record.name}
            renderFields={(form, setForm) => (
              <>
                <FormField
                  id="goal-name"
                  label={financeFormMetadata.nameLabel}
                  value={form.name}
                  maxLength={100}
                  onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                  required
                />
                <FormField
                  id="goal-target"
                  label={financeFormMetadata.goalTargetLabel}
                  type="text"
                  inputMode="decimal"
                  pattern={financeFormMetadata.amountPattern}
                  placeholder={financeFormMetadata.amountPlaceholder}
                  value={form.target_amount}
                  onChange={(event) => setForm((current) => ({ ...current, target_amount: event.target.value }))}
                  required
                />
                <FormField
                  id="goal-current"
                  label={financeFormMetadata.goalCurrentLabel}
                  tooltip={financeFormMetadata.goalCurrentTooltip}
                  type="text"
                  inputMode="decimal"
                  pattern={financeFormMetadata.amountPattern}
                  value={form.current_amount}
                  onChange={(event) => setForm((current) => ({ ...current, current_amount: event.target.value }))}
                  required
                />
                <FormField
                  id="goal-date"
                  label={financeFormMetadata.goalDateLabel}
                  type="date"
                  value={form.target_date}
                  onChange={(event) => setForm((current) => ({ ...current, target_date: event.target.value }))}
                />
                <SelectField
                  id="goal-status"
                  label={financeFormMetadata.goalStatusLabel}
                  options={goalStatusOptions}
                  value={form.status}
                  onChange={(status) => setForm((current) => ({ ...current, status: status as GoalStatus }))}
                  required
                />
                <FormField
                  id="goal-description"
                  label={financeFormMetadata.descriptionLabel}
                  value={form.description}
                  maxLength={240}
                  onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))}
                />
              </>
            )}
          />
        )}
      </div>
    </>
  );
}
