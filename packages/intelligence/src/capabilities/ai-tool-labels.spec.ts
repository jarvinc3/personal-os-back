import {
  aiToolLabels,
  appliedActionLabel,
  labelledCapabilities,
  toolCallEffect,
  toolCallLabel,
  toolStartLabel,
  toolSummary,
} from './ai-tool-labels';

describe('aiToolLabels', () => {
  it('nombra el mes del resumen en gerundio y en pasado', () => {
    const labels = aiToolLabels({
      capabilityId: 'finance_monthly_summary',
      arguments: { month: '2026-12' },
    });

    expect(labels).toEqual({
      start: 'Consultando el resumen de diciembre…',
      end: 'Consulté el resumen de diciembre',
      failure: 'No pude leer el resumen de diciembre',
      summary: 'Resumen del mes',
    });
  });

  it('nombra el mes de los presupuestos y cae al genérico sin mes válido', () => {
    expect(
      aiToolLabels({
        capabilityId: 'finance_budget_overview',
        arguments: { month: '2026-07' },
      })?.end,
    ).toBe('Consulté los presupuestos de julio');
    expect(
      aiToolLabels({
        capabilityId: 'finance_budget_overview',
        arguments: { month: 'julio' },
      })?.end,
    ).toBe('Consulté los presupuestos del mes');
    expect(
      aiToolLabels({
        capabilityId: 'finance_budget_overview',
        arguments: {},
      })?.end,
    ).toBe('Consulté los presupuestos del mes');
  });

  it('en una escritura dice que deja el cambio para confirmar', () => {
    const labels = aiToolLabels({
      capabilityId: 'finance_budget_update_limit',
      arguments: { categoryName: 'Alimentación' },
    });

    expect(labels).toEqual({
      start: 'Preparando el tope de Alimentación…',
      end: 'Dejé el tope de Alimentación para confirmar',
      failure: 'No pude preparar el tope de Alimentación',
      summary: 'Cambio de tope',
    });
  });

  it('no repite argumentos sensibles ni importes en la etiqueta', () => {
    const labels = aiToolLabels({
      capabilityId: 'finance_budget_update_limit',
      arguments: {
        categoryName: 'Alimentación',
        budgetId: '0f5a1b0c-3c9c-4c58-b0e6-9c4b1e2a7d10',
        accountNumber: '1234567890123456',
        proposedLimit: '8000.00',
      },
    });

    expect(JSON.stringify(labels)).not.toContain('1234567890123456');
    expect(JSON.stringify(labels)).not.toContain('8000.00');
    expect(JSON.stringify(labels)).not.toContain('0f5a1b0c');
  });

  it('usa textos genéricos para una capacidad sin registro', () => {
    expect(
      aiToolLabels({ capabilityId: 'unknown_tool', arguments: {} }),
    ).toBeNull();
    expect(
      toolStartLabel({ capabilityId: 'unknown_tool', arguments: {} }),
    ).toBe('Consultando tus datos…');
    expect(
      toolCallLabel({
        capabilityId: 'unknown_tool',
        arguments: {},
        ok: false,
      }),
    ).toBe('No pude completar esa consulta');
    expect(toolSummary({ capabilityId: 'unknown_tool', arguments: {} })).toBe(
      'Consulta',
    );
    expect(toolCallEffect('unknown_tool')).toBe('READ');
  });

  it('declara el efecto de cada capacidad con etiqueta', () => {
    expect(labelledCapabilities()).toEqual([
      { capabilityId: 'finance_monthly_summary', effect: 'READ' },
      { capabilityId: 'finance_budget_overview', effect: 'READ' },
      { capabilityId: 'finance_budget_update_limit', effect: 'WRITE' },
      { capabilityId: 'finance_transaction_list', effect: 'READ' },
      { capabilityId: 'finance_transaction_get', effect: 'READ' },
      { capabilityId: 'finance_account_list', effect: 'READ' },
      { capabilityId: 'finance_card_list', effect: 'READ' },
      { capabilityId: 'finance_category_list', effect: 'READ' },
      { capabilityId: 'finance_spending_by_category', effect: 'READ' },
      { capabilityId: 'finance_transaction_create', effect: 'WRITE' },
      { capabilityId: 'finance_transaction_update', effect: 'WRITE' },
      { capabilityId: 'finance_transaction_confirm', effect: 'WRITE' },
      { capabilityId: 'finance_transfer_create', effect: 'WRITE' },
      { capabilityId: 'finance_card_payment_create', effect: 'WRITE' },
      { capabilityId: 'finance_balance_adjust', effect: 'WRITE' },
      { capabilityId: 'finance_category_create', effect: 'WRITE' },
      { capabilityId: 'finance_budget_create', effect: 'WRITE' },
      { capabilityId: 'finance_savings_goal_list', effect: 'READ' },
      { capabilityId: 'finance_savings_goal_create', effect: 'WRITE' },
      { capabilityId: 'finance_savings_goal_update', effect: 'WRITE' },
      { capabilityId: 'finance_savings_goal_allocate', effect: 'WRITE' },
      { capabilityId: 'finance_loan_list', effect: 'READ' },
      { capabilityId: 'finance_loan_schedule', effect: 'READ' },
      { capabilityId: 'finance_loan_prepayment_preview', effect: 'READ' },
      { capabilityId: 'finance_loan_pay_installment', effect: 'WRITE' },
      { capabilityId: 'finance_loan_prepay', effect: 'WRITE' },
      { capabilityId: 'finance_receivable_list', effect: 'READ' },
      { capabilityId: 'finance_receivable_get', effect: 'READ' },
      { capabilityId: 'finance_receivable_payment_record', effect: 'WRITE' },
      { capabilityId: 'finance_transaction_link', effect: 'WRITE' },
      { capabilityId: 'finance_subscription_list', effect: 'READ' },
      { capabilityId: 'finance_subscription_summary', effect: 'READ' },
      { capabilityId: 'finance_subscription_upcoming', effect: 'READ' },
      { capabilityId: 'finance_subscription_alert_list', effect: 'READ' },
      { capabilityId: 'finance_subscription_pause', effect: 'WRITE' },
      { capabilityId: 'finance_subscription_resume', effect: 'WRITE' },
      { capabilityId: 'finance_subscription_alert_dismiss', effect: 'WRITE' },
      { capabilityId: 'finance_subscription_payment_record', effect: 'WRITE' },
      { capabilityId: 'finance_recurring_list', effect: 'READ' },
      { capabilityId: 'finance_merchant_list', effect: 'READ' },
      { capabilityId: 'finance_merchant_create', effect: 'WRITE' },
      { capabilityId: 'finance_merchant_duplicate_dismiss', effect: 'WRITE' },
      { capabilityId: 'finance_spending_over_time', effect: 'READ' },
      { capabilityId: 'finance_weekly_summary', effect: 'READ' },
      { capabilityId: 'finance_balance_sheet', effect: 'READ' },
      { capabilityId: 'finance_bank_charge_list', effect: 'READ' },
      { capabilityId: 'finance_card_statement_list', effect: 'READ' },
      { capabilityId: 'finance_card_statement_get', effect: 'READ' },
      { capabilityId: 'finance_institution_list', effect: 'READ' },
      { capabilityId: 'finance_base_currency_update', effect: 'WRITE' },
      { capabilityId: 'finance_exchange_rate_list', effect: 'READ' },
      {
        capabilityId: 'finance_notification_preferences_update',
        effect: 'WRITE',
      },
      { capabilityId: 'user_profile_get', effect: 'READ' },
      { capabilityId: 'user_profile_update', effect: 'WRITE' },
      { capabilityId: 'user_week_start_update', effect: 'WRITE' },
      { capabilityId: 'user_release_notes_seen_mark', effect: 'WRITE' },
      { capabilityId: 'user_module_toggle', effect: 'WRITE' },
      { capabilityId: 'user_module_settings_update', effect: 'WRITE' },
      { capabilityId: 'notification_preferences_update', effect: 'WRITE' },
      { capabilityId: 'notification_list', effect: 'READ' },
      { capabilityId: 'notification_unread_count', effect: 'READ' },
      { capabilityId: 'notification_create', effect: 'WRITE' },
      { capabilityId: 'notification_mark_read', effect: 'WRITE' },
      { capabilityId: 'finance_account_delete', effect: 'WRITE' },
      { capabilityId: 'finance_card_delete', effect: 'WRITE' },
      { capabilityId: 'finance_institution_delete', effect: 'WRITE' },
      { capabilityId: 'finance_loan_delete', effect: 'WRITE' },
      { capabilityId: 'finance_transaction_delete', effect: 'WRITE' },
      { capabilityId: 'finance_category_delete', effect: 'WRITE' },
      { capabilityId: 'finance_budget_delete', effect: 'WRITE' },
      { capabilityId: 'finance_merchant_delete', effect: 'WRITE' },
      { capabilityId: 'finance_receivable_delete', effect: 'WRITE' },
      { capabilityId: 'finance_savings_goal_delete', effect: 'WRITE' },
      { capabilityId: 'finance_recycle_bin_list', effect: 'READ' },
      { capabilityId: 'finance_recycle_bin_restore', effect: 'WRITE' },
      { capabilityId: 'finance_transaction_reverse', effect: 'WRITE' },
      { capabilityId: 'finance_transfer_reverse', effect: 'WRITE' },
      { capabilityId: 'finance_transaction_merge', effect: 'WRITE' },
      { capabilityId: 'finance_transaction_unlink', effect: 'WRITE' },
      { capabilityId: 'finance_statement_import_apply', effect: 'WRITE' },
      { capabilityId: 'finance_merchant_merge', effect: 'WRITE' },
      { capabilityId: 'finance_subscription_cancel', effect: 'WRITE' },
      { capabilityId: 'finance_receivable_write_off', effect: 'WRITE' },
      { capabilityId: 'finance_reconciliation_preview', effect: 'READ' },
      { capabilityId: 'finance_reconciliation_apply', effect: 'WRITE' },
      { capabilityId: 'finance_account_create', effect: 'WRITE' },
      { capabilityId: 'finance_account_update', effect: 'WRITE' },
      { capabilityId: 'finance_card_create', effect: 'WRITE' },
      { capabilityId: 'finance_card_update', effect: 'WRITE' },
      { capabilityId: 'finance_card_balance_update', effect: 'WRITE' },
      { capabilityId: 'finance_card_credit_limit_update', effect: 'WRITE' },
      { capabilityId: 'finance_category_update', effect: 'WRITE' },
      { capabilityId: 'finance_institution_create', effect: 'WRITE' },
      { capabilityId: 'finance_institution_update', effect: 'WRITE' },
      { capabilityId: 'finance_merchant_update', effect: 'WRITE' },
      { capabilityId: 'finance_merchant_duplicate_restore', effect: 'WRITE' },
      { capabilityId: 'finance_budget_update', effect: 'WRITE' },
      { capabilityId: 'finance_loan_create', effect: 'WRITE' },
      { capabilityId: 'finance_loan_update', effect: 'WRITE' },
      { capabilityId: 'finance_receivable_create', effect: 'WRITE' },
      { capabilityId: 'finance_receivable_update', effect: 'WRITE' },
      { capabilityId: 'finance_recurring_create', effect: 'WRITE' },
      { capabilityId: 'finance_recurring_update', effect: 'WRITE' },
      { capabilityId: 'finance_subscription_create', effect: 'WRITE' },
      { capabilityId: 'finance_subscription_update', effect: 'WRITE' },
      { capabilityId: 'finance_transfer_update', effect: 'WRITE' },
      { capabilityId: 'finance_card_payment_update', effect: 'WRITE' },
      { capabilityId: 'finance_card_payment_confirm', effect: 'WRITE' },
      { capabilityId: 'finance_card_payment_unconfirm', effect: 'WRITE' },
      { capabilityId: 'finance_card_payment_delete', effect: 'WRITE' },
      { capabilityId: 'finance_transfer_confirm', effect: 'WRITE' },
      { capabilityId: 'finance_transfer_unconfirm', effect: 'WRITE' },
      { capabilityId: 'finance_transfer_delete', effect: 'WRITE' },
      { capabilityId: 'finance_transaction_unconfirm', effect: 'WRITE' },
      { capabilityId: 'finance_transaction_not_duplicate', effect: 'WRITE' },
      { capabilityId: 'finance_card_balance_delete', effect: 'WRITE' },
      { capabilityId: 'finance_receivable_credit_apply', effect: 'WRITE' },
      {
        capabilityId: 'finance_savings_goal_allocation_delete',
        effect: 'WRITE',
      },
      { capabilityId: 'finance_account_get', effect: 'READ' },
      { capabilityId: 'finance_account_history', effect: 'READ' },
      { capabilityId: 'finance_card_get', effect: 'READ' },
      { capabilityId: 'finance_card_history', effect: 'READ' },
      { capabilityId: 'finance_budget_get', effect: 'READ' },
      { capabilityId: 'finance_budget_transactions', effect: 'READ' },
      { capabilityId: 'finance_currency_list', effect: 'READ' },
      { capabilityId: 'finance_entity_lookup', effect: 'READ' },
      { capabilityId: 'finance_quick_entry_parse', effect: 'READ' },
      { capabilityId: 'finance_merchant_suggest', effect: 'READ' },
      { capabilityId: 'finance_merchant_get', effect: 'READ' },
      { capabilityId: 'finance_merchant_duplicates', effect: 'READ' },
      { capabilityId: 'finance_loan_get', effect: 'READ' },
      { capabilityId: 'finance_loan_installments', effect: 'READ' },
      { capabilityId: 'finance_savings_goal_get', effect: 'READ' },
      { capabilityId: 'finance_savings_goal_allocations', effect: 'READ' },
      { capabilityId: 'finance_subscription_get', effect: 'READ' },
      { capabilityId: 'finance_subscription_payments', effect: 'READ' },
      { capabilityId: 'finance_statement_import_get', effect: 'READ' },
      { capabilityId: 'finance_import_review_list', effect: 'READ' },
      { capabilityId: 'finance_reconciliation_status', effect: 'READ' },
      { capabilityId: 'finance_reconciliation_list', effect: 'READ' },
      { capabilityId: 'finance_reconciliation_get', effect: 'READ' },
      { capabilityId: 'finance_integrity_check', effect: 'READ' },
      { capabilityId: 'brand_search', effect: 'READ' },
      { capabilityId: 'finance_card_statement_import', effect: 'WRITE' },
      { capabilityId: 'finance_account_statement_import', effect: 'WRITE' },
      { capabilityId: 'finance_statement_import_line_update', effect: 'WRITE' },
      { capabilityId: 'finance_statement_import_discard', effect: 'WRITE' },
      { capabilityId: 'finance_card_statement_update', effect: 'WRITE' },
      { capabilityId: 'finance_import_review_resolve', effect: 'WRITE' },
      { capabilityId: 'finance_reconciliation_delete', effect: 'WRITE' },
      { capabilityId: 'finance_integrity_recalculate', effect: 'WRITE' },
      { capabilityId: 'finance_institution_logo_set', effect: 'WRITE' },
      { capabilityId: 'finance_merchant_logo_set', effect: 'WRITE' },
      { capabilityId: 'finance_merchant_logo_delete', effect: 'WRITE' },
      { capabilityId: 'finance_subscription_logo_set', effect: 'WRITE' },
      { capabilityId: 'ai_knowledge_delete', effect: 'WRITE' },
      { capabilityId: 'ai_email_dashboard_get', effect: 'READ' },
      { capabilityId: 'ai_email_message_list', effect: 'READ' },
      { capabilityId: 'ai_email_message_get', effect: 'READ' },
      { capabilityId: 'ai_email_usage_get', effect: 'READ' },
      { capabilityId: 'ai_email_dataset_get', effect: 'READ' },
      { capabilityId: 'ai_email_connection_diagnostics', effect: 'READ' },
      { capabilityId: 'ai_email_connect_link', effect: 'READ' },
      { capabilityId: 'ai_product_proposal_list', effect: 'READ' },
      { capabilityId: 'ai_email_sample_import_status', effect: 'READ' },
      { capabilityId: 'ai_email_sync', effect: 'WRITE' },
      { capabilityId: 'ai_email_sync_bhd', effect: 'WRITE' },
      { capabilityId: 'ai_email_sample_import_start', effect: 'WRITE' },
      { capabilityId: 'ai_product_proposal_discover', effect: 'WRITE' },
      { capabilityId: 'ai_product_proposal_update', effect: 'WRITE' },
      { capabilityId: 'ai_product_proposal_approve', effect: 'WRITE' },
      { capabilityId: 'ai_product_proposal_discard', effect: 'WRITE' },
      { capabilityId: 'finance_email_product_create', effect: 'WRITE' },
      { capabilityId: 'ai_review_queue_list', effect: 'READ' },
      { capabilityId: 'ai_review_group_list', effect: 'READ' },
      { capabilityId: 'ai_run_list', effect: 'READ' },
      { capabilityId: 'ai_knowledge_list', effect: 'READ' },
      { capabilityId: 'ai_knowledge_export', effect: 'READ' },
      { capabilityId: 'ai_memory_list', effect: 'READ' },
      { capabilityId: 'ai_signal_list', effect: 'READ' },
      { capabilityId: 'ai_signal_get', effect: 'READ' },
      { capabilityId: 'ai_review_group_verify', effect: 'WRITE' },
      { capabilityId: 'ai_message_verify_batch', effect: 'WRITE' },
      { capabilityId: 'ai_message_verify', effect: 'WRITE' },
      { capabilityId: 'ai_run_evaluate', effect: 'WRITE' },
      { capabilityId: 'ai_run_compare', effect: 'WRITE' },
      { capabilityId: 'ai_memory_update', effect: 'WRITE' },
      { capabilityId: 'ai_memory_confirm', effect: 'WRITE' },
      { capabilityId: 'ai_memory_discard', effect: 'WRITE' },
      { capabilityId: 'ai_memory_delete', effect: 'WRITE' },
    ]);
  });
});

describe('appliedActionLabel', () => {
  it('nombra el cambio de tope con los dos importes', () => {
    expect(
      appliedActionLabel({
        capabilityId: 'finance_budget_update_limit',
        payload: { categoryName: 'Comida', currentLimit: '6500.00' },
        appliedResult: { limitAmount: '8000.00' },
      }),
    ).toBe('Tope de Comida 6,500 → 8,000');
  });

  it('sin los importes nombra el cambio y no inventa cifras', () => {
    expect(
      appliedActionLabel({
        capabilityId: 'finance_budget_update_limit',
        payload: { categoryName: 'Comida' },
        appliedResult: null,
      }),
    ).toBe('Tope de Comida');
  });

  it('una capacidad sin etiqueta no devuelve texto', () => {
    expect(
      appliedActionLabel({
        capabilityId: 'finance.create_transaction',
        payload: {},
        appliedResult: null,
      }),
    ).toBeNull();
  });
});
