export const EMAIL_CATEGORY_HINTS = Symbol['for'](
  'personal-os.contracts.email-category-hints',
);

export type EmailCategoryType = 'EXPENSE' | 'INCOME' | 'TRANSFER';

/** Una categoría del sistema o personalizada que el usuario puede ver. */
export type EmailCategoryHintOption = {
  readonly name: string;
  readonly type: EmailCategoryType;
};

/** Lo implementa el dueño de las categorías; lo consume Intelligence. */
export interface EmailCategoryHintsPort {
  readEmailCategoryHints(
    userId: string,
  ): Promise<readonly EmailCategoryHintOption[]>;
}
