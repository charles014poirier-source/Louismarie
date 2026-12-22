'use client';

// Fenêtres de l'administration : créer ou modifier une ligne, confirmer une suppression.
//
// Accessibles : rôle de fenêtre modale annoncée, focus pris à l'ouverture puis rendu à
// l'élément qui l'avait appelée, fermeture par Échap, tabulation maintenue à l'intérieur.

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { getAdminClient } from '@/lib/admin/client';
import { useAdminData } from '@/lib/admin/data';
import { formProblems, initialForm, toValues, type FormValue } from '@/lib/admin/form-values';
import { createRow, updateRow, type Outcome } from '@/lib/admin/mutations';
import { MediaThumb } from '@/lib/admin/media';
import { rowTitle } from '@/lib/admin/overview';
import { useToasts } from '@/components/admin/Toasts';
import { Button } from '@/components/admin/ui';
import { FieldFor } from '@/components/admin/form';
import { specOf, type FieldSpec, type TableSpec } from '@/lib/admin/schema';
import { PRIMARY_KEY, type TableName } from '@/lib/content/tables';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function DialogFrame({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const node = panel.current;
    const first = node?.querySelector<HTMLElement>('[data-autofocus]') ?? node?.querySelector<HTMLElement>('input, select, textarea') ?? node?.querySelector<HTMLElement>(FOCUSABLE);
    first?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close.current();
        return;
      }
      if (event.key !== 'Tab' || !node) return;
      const items = [...node.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((element) => !element.hasAttribute('hidden'));
      if (items.length === 0) return;
      const firstItem = items[0];
      const lastItem = items[items.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === firstItem || !node.contains(active))) {
        event.preventDefault();
        lastItem.focus();
      } else if (!event.shiftKey && (active === lastItem || !node.contains(active))) {
        event.preventDefault();
        firstItem.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
      before?.focus();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-zinc-900/60 sm:items-center sm:p-6">
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white shadow-xl sm:max-h-[85vh] sm:max-w-2xl sm:rounded-xl"
      >
        <header className="sticky top-0 flex items-start justify-between gap-4 border-b border-zinc-200 bg-white px-5 py-4">
          <h2 id={titleId} className="text-lg font-semibold text-zinc-900 [overflow-wrap:anywhere]">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la fenêtre"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-xl leading-none text-zinc-700 hover:bg-zinc-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900"
          >
            <span aria-hidden="true">×</span>
          </button>
        </header>
        <div className="px-5 py-5">{children}</div>
      </div>
    </div>
  );
}

// Table sans description modifiable : le formulaire ne s'ouvre pas (voir `RecordDialog`).
const FALLBACK_SPEC: TableSpec = { label: '', singular: '', title: 'id', ordering: null, publishable: false, singleton: true, deletable: false, fields: [] };

function Fields({
  spec,
  table,
  form,
  errors,
  setForm,
  creating,
}: {
  spec: TableSpec;
  table: TableName;
  form: Record<string, FormValue>;
  errors: Record<string, string>;
  setForm: (key: string, value: FormValue) => void;
  creating: boolean;
}) {
  const id = useId();
  let first = true;
  return (
    <div className="flex flex-col gap-4">
      {spec.fields.map((field: FieldSpec) => {
        const autoFocus = first && field.type !== 'image' && field.type !== 'boolean' && field.type !== 'list';
        if (autoFocus) first = false;
        return (
          <FieldFor
            key={field.key}
            field={field}
            id={`${id}-${field.key}`}
            value={form[field.key] ?? ''}
            onChange={(value) => setForm(field.key, value)}
            error={errors[field.key]}
            disabled={!creating && field.lockedAfterCreation === true}
            autoFocus={autoFocus}
          />
        );
      })}
      {spec.publishable ? (
        <FieldFor
          field={{ key: 'is_published', label: 'Publié sur le site', type: 'boolean', help: 'Décoché : la ligne reste en brouillon, invisible sur le site public, et n’apparaît qu’ici.' }}
          id={`${id}-is_published`}
          value={form.is_published === true}
          onChange={(value) => setForm('is_published', value)}
          error={errors.is_published}
        />
      ) : null}
    </div>
  );
}

/** Créer une ligne (`row` à null) ou la modifier. Les règles de la base restent le dernier mot. */
export function RecordDialog({ table, row, onClose }: { table: TableName; row: Record<string, unknown> | null; onClose: () => void }) {
  const definition = specOf(table);
  const { tables, refresh, images } = useAdminData();
  const { notify } = useToasts();
  const [form, setForm] = useState<Record<string, FormValue>>(() => initialForm(definition ?? FALLBACK_SPEC, row));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!definition) return null;
  const spec: TableSpec = definition;
  const creating = row === null;
  const existing = (tables?.[table] ?? []) as unknown as Record<string, unknown>[];
  const editing = creating ? null : row;
  const image = table === 'images' ? images.find((item) => item.id === row?.id) : undefined;

  function set(key: string, value: FormValue) {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found = formProblems(spec, form);
    if (Object.keys(found).length) {
      setErrors(found);
      setProblem('Le formulaire contient des champs à corriger : ils sont signalés ci-dessous.');
      return;
    }
    setBusy(true);
    setProblem(null);
    const client = getAdminClient();
    const values = toValues(spec, form);
    const result: Outcome = editing
      ? await updateRow(client, table, editing[PRIMARY_KEY[table]] as string | number, values)
      : await createRow(client, table, values, existing);
    if (!result.ok) {
      setProblem(result.message);
      setBusy(false);
      return;
    }
    await refresh([table]);
    const title = rowTitle(table, { ...editing, ...values });
    notify('success', creating ? `Ajout effectué : « ${title} » figure maintenant dans ${spec.label.toLowerCase()} (${form.is_published === true ? 'publié' : 'brouillon'}).` : `Modification enregistrée : « ${title} ».`);
    onClose();
  }

  const singular = spec.singular.replace(/^(un|une|le|la|les|l’) /, '');
  const name = editing ? rowTitle(table, editing) : null;

  return (
    <DialogFrame title={creating ? `Ajouter ${spec.singular}` : `Modifier ${singular} : « ${name} »`} onClose={() => (busy ? undefined : onClose())}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-5">
        {image ? (
          <p className="flex items-center gap-3 rounded-md border border-zinc-200 p-2 text-sm text-zinc-600">
            <MediaThumb image={image} size={56} className="rounded" />
            <span>
              {image.file_name}
              <br />
              {image.width} × {image.height} px — fichiers et dimensions se gèrent à la médiathèque, pas ici.
            </span>
          </p>
        ) : null}

        <Fields spec={spec} table={table} form={form} errors={errors} setForm={set} creating={creating} />

        {problem ? (
          <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
            {problem}
          </p>
        ) : null}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Annuler
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? 'Enregistrement…' : creating ? 'Ajouter' : 'Enregistrer'}
          </Button>
        </div>
      </form>
    </DialogFrame>
  );
}

/** Demande confirmation avant une action irréversible. Le bouton le plus sûr a le focus. */
export function ConfirmDialog({
  title,
  children,
  confirmLabel = 'Supprimer',
  confirmDisabled = false,
  onConfirm,
  onClose,
}: {
  title: string;
  children: ReactNode;
  confirmLabel?: string;
  /** La confirmation est impossible (ligne encore utilisée) : le bouton reste visible, inactif. */
  confirmDisabled?: boolean;
  /** Renvoie la raison du refus, ou `null` si tout s'est passé. */
  onConfirm: () => Promise<string | null>;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    const refused = await onConfirm();
    if (refused) {
      setProblem(refused);
      setBusy(false);
    }
  }

  return (
    <DialogFrame title={title} onClose={() => (busy ? undefined : onClose())}>
      <div className="flex flex-col gap-5">
        <div className="text-sm leading-6 text-zinc-700">{children}</div>
        {problem ? (
          <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
            {problem}
          </p>
        ) : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={busy} data-autofocus>
            Annuler
          </Button>
          <Button onClick={run} disabled={busy || confirmDisabled} className="bg-red-800 hover:bg-red-700 focus-visible:outline-red-800">
            {busy ? 'Suppression…' : confirmLabel}
          </Button>
        </div>
      </div>
    </DialogFrame>
  );
}
