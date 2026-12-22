'use client';

// Champs de formulaire, accessibles par construction : chaque contrôle a un libellé rattaché,
// son aide et son erreur sont annoncées (aria-describedby), l'erreur est visible en clair et
// le champ invalide est identifié (aria-invalid).

import { useId, useState, type ReactNode } from 'react';
import { useAdminData } from '@/lib/admin/data';
import { MediaThumb, type ImageRow } from '@/lib/admin/media';

export const CONTROL =
  'block w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-zinc-900 aria-[invalid=true]:border-red-600 disabled:bg-zinc-50 disabled:text-zinc-500';

const SMALL_BUTTON =
  'inline-flex min-h-9 shrink-0 items-center justify-center rounded-md border border-zinc-300 bg-white px-3 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 disabled:cursor-not-allowed disabled:opacity-50';

interface Base {
  id: string;
  label: string;
  required?: boolean;
  help?: string;
  error?: string;
}

function describedBy(id: string, help?: string, error?: string): string | undefined {
  const ids = [help ? `${id}-aide` : '', error ? `${id}-erreur` : ''].filter(Boolean);
  return ids.length ? ids.join(' ') : undefined;
}

function Frame({ id, label, required, help, error, children, linked = true }: Base & { children: ReactNode; linked?: boolean }) {
  return (
    <div>
      {linked ? (
        <label htmlFor={id} className="block text-sm font-medium text-zinc-800">
          {label}
          {required ? (
            <span className="text-red-700" aria-hidden="true">
              {' '}
              *
            </span>
          ) : null}
        </label>
      ) : (
        <p className="text-sm font-medium text-zinc-800" id={`${id}-libelle`}>
          {label}
          {required ? (
            <span className="text-red-700" aria-hidden="true">
              {' '}
              *
            </span>
          ) : null}
        </p>
      )}
      {help ? (
        <p id={`${id}-aide`} className="mt-1 text-xs leading-5 text-zinc-500">
          {help}
        </p>
      ) : null}
      <div className="mt-1.5">{children}</div>
      {error ? (
        <p id={`${id}-erreur`} className="mt-1.5 text-sm font-medium text-red-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}

const aria = (base: Base) => ({
  'aria-invalid': base.error ? true : undefined,
  'aria-describedby': describedBy(base.id, base.help, base.error),
});

export function TextField({
  value,
  onChange,
  multiline = false,
  suggestions,
  disabled = false,
  max,
  rows = 4,
  placeholder,
  autoFocus = false,
  ...base
}: Base & {
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
  suggestions?: string[];
  disabled?: boolean;
  max?: number;
  rows?: number;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  return (
    <Frame {...base}>
      {multiline ? (
        <textarea {...aria(base)} id={base.id} rows={rows} className={`${CONTROL} leading-5`} value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled} required={base.required} maxLength={max} placeholder={placeholder} autoFocus={autoFocus} />
      ) : (
        <input
          {...aria(base)}
          id={base.id}
          type="text"
          autoComplete="off"
          className={CONTROL}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          disabled={disabled}
          required={base.required}
          maxLength={max}
          list={suggestions ? `${base.id}-suggestions` : undefined}
          placeholder={placeholder}
          autoFocus={autoFocus}
        />
      )}
      {suggestions ? (
        <datalist id={`${base.id}-suggestions`}>
          {suggestions.map((suggestion) => (
            <option key={suggestion} value={suggestion} />
          ))}
        </datalist>
      ) : null}
    </Frame>
  );
}

export function NumberField({ value, onChange, ...base }: Base & { value: string; onChange: (value: string) => void }) {
  return (
    <Frame {...base}>
      <input
        {...aria(base)}
        id={base.id}
        type="number"
        inputMode="numeric"
        step={1}
        className={`${CONTROL} w-32`}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        required={base.required}
      />
    </Frame>
  );
}

export function SelectField({
  value,
  onChange,
  options,
  disabled = false,
  autoFocus = false,
  ...base
}: Base & { value: string; onChange: (value: string) => void; options: { value: string; label: string }[]; disabled?: boolean; autoFocus?: boolean }) {
  return (
    <Frame {...base}>
      <select {...aria(base)} id={base.id} className={CONTROL} value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled} required={base.required} autoFocus={autoFocus}>
        <option value="">— Choisir —</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </Frame>
  );
}

export function CheckboxField({ value, onChange, ...base }: Base & { value: boolean; onChange: (value: boolean) => void }) {
  return (
    <div>
      <label className="flex items-start gap-3 text-sm text-zinc-800">
        <input
          {...aria(base)}
          id={base.id}
          type="checkbox"
          checked={value}
          onChange={(event) => onChange(event.target.checked)}
          className="mt-0.5 h-5 w-5 rounded border-zinc-300 accent-zinc-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900"
        />
        <span>
          <span className="font-medium">{base.label}</span>
          {base.required ? (
            <span className="text-red-700" aria-hidden="true">
              {' '}
              *
            </span>
          ) : null}
          {base.help ? <span className="block text-xs leading-5 text-zinc-500">{base.help}</span> : null}
        </span>
      </label>
      {base.error ? (
        <p id={`${base.id}-erreur`} className="ml-8 mt-1 text-sm font-medium text-red-700">
          {base.error}
        </p>
      ) : null}
    </div>
  );
}

/** Une valeur par ligne : métiers, badges, textes d'une information clé. */
export function ListField({ value, onChange, rows = 4, ...base }: Base & { value: string; onChange: (value: string) => void; rows?: number }) {
  return (
    <Frame {...base}>
      <textarea {...aria(base)} id={base.id} rows={rows} className={`${CONTROL} leading-5`} value={value} onChange={(event) => onChange(event.target.value)} required={base.required} />
    </Frame>
  );
}

/** Une image de la médiathèque : choix par aperçus, avec recherche. */
export function MediaField({ value, onChange, ...base }: Base & { value: string; onChange: (id: string) => void }) {
  const { images } = useAdminData();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const search = useId();
  const selected = images.find((image) => image.id === value);
  const needle = query.trim().toLowerCase();
  const shown = images
    .filter((image) => !needle || `${image.file_name ?? ''} ${image.alt ?? ''} ${image.caption ?? ''}`.toLowerCase().includes(needle))
    .slice(0, 60);

  function pick(image: ImageRow) {
    onChange(image.id);
    setOpen(false);
  }

  return (
    <Frame {...base} linked={false}>
      <div className="flex flex-wrap items-center gap-3 rounded-md border border-zinc-200 p-2">
        <MediaThumb image={selected} size={56} className="rounded" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-zinc-900 [overflow-wrap:anywhere]">{selected ? selected.file_name ?? selected.alt ?? 'Image sans nom' : 'Aucune image choisie'}</p>
          <p className="text-xs text-zinc-500">{selected ? `${selected.width} × ${selected.height} px` : 'Choisir une image de la médiathèque.'}</p>
        </div>
        <button type="button" className={SMALL_BUTTON} onClick={() => setOpen((current) => !current)} aria-expanded={open}>
          {selected ? 'Changer' : 'Choisir…'}
        </button>
        {selected && !base.required ? (
          <button
            type="button"
            className={SMALL_BUTTON}
            onClick={() => {
              onChange('');
              setOpen(false);
            }}
          >
            Retirer
          </button>
        ) : null}
      </div>

      {open ? (
        <div className="mt-2 rounded-md border border-zinc-200 p-3">
          <div className="mb-3">
            <label htmlFor={search} className="sr-only">
              Rechercher une image
            </label>
            <input id={search} type="search" autoComplete="off" className={CONTROL} placeholder="Rechercher par nom de fichier ou texte alternatif" value={query} onChange={(event) => setQuery(event.target.value)} />
          </div>
          {shown.length === 0 ? <p className="text-sm text-zinc-500">Aucune image ne correspond.</p> : null}
          <div role="radiogroup" aria-labelledby={`${base.id}-libelle`} className="grid max-h-72 grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-4">
            {shown.map((image) => {
              const active = image.id === value;
              return (
                <button
                  key={image.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  title={image.file_name ?? image.alt ?? ''}
                  onClick={() => pick(image)}
                  className={`flex flex-col items-center gap-1 rounded-md border p-1.5 text-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 ${
                    active ? 'border-zinc-900 ring-2 ring-zinc-900' : 'border-zinc-200 hover:border-zinc-400'
                  }`}
                >
                  <MediaThumb image={image} size={64} className="rounded" />
                  <span className="line-clamp-2 text-[11px] leading-4 text-zinc-600 [overflow-wrap:anywhere]">{(image.file_name ?? 'image').split('/').pop()}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </Frame>
  );
}

/** Une catégorie (d'un type donné) ou un réseau social, choisi par son nom. */
export function ReferenceField({
  value,
  onChange,
  reference,
  kind,
  ...base
}: Base & { value: string; onChange: (id: string) => void; reference: 'category' | 'social'; kind?: 'film' | 'theatre' | 'photo' }) {
  const { categories, socialLinks } = useAdminData();
  const options =
    reference === 'category'
      ? categories.filter((row) => row.kind === kind).map((row) => ({ value: row.id, label: row.label || row.slug || 'Catégorie sans nom' }))
      : socialLinks.map((row) => ({ value: row.id, label: `${row.label || row.platform}${row.platform ? ` (${row.platform})` : ''}` }));
  options.sort((a, b) => a.label.localeCompare(b.label, 'fr'));
  const help = options.length === 0 ? (reference === 'category' ? 'Aucune catégorie de ce type : en créer une d’abord, dans la rubrique Photos.' : 'Aucun réseau social : en créer un d’abord, dans « Mes informations ».') : base.help;
  return <SelectField {...base} help={help} value={value} onChange={onChange} options={options} />;
}

export function FieldFor({
  field,
  value,
  onChange,
  error,
  id,
  disabled = false,
  autoFocus = false,
}: {
  field: { key: string; label: string; type: string; required?: boolean; help?: string; maxLength?: number; options?: { value: string; label: string }[]; kind?: 'film' | 'theatre' | 'photo' };
  value: string | boolean;
  onChange: (value: string | boolean) => void;
  error?: string;
  id: string;
  disabled?: boolean;
  autoFocus?: boolean;
}) {
  const base = { id, label: field.label, required: field.required, help: field.help, error };
  const text = (change: (value: string) => void) => (next: string) => change(next);
  switch (field.type) {
    case 'textarea':
      return <TextField {...base} value={String(value ?? '')} onChange={text(onChange)} multiline disabled={disabled} autoFocus={autoFocus} />;
    case 'number':
      return <NumberField {...base} value={String(value ?? '')} onChange={text(onChange)} />;
    case 'url':
    case 'email':
    case 'focus':
    case 'text':
      return (
        <TextField
          {...base}
          value={String(value ?? '')}
          onChange={text(onChange)}
          disabled={disabled}
          max={field.maxLength}
          autoFocus={autoFocus}
          suggestions={field.options?.map((option) => option.value)}
          placeholder={field.type === 'focus' ? '50% 50%' : undefined}
        />
      );
    case 'select':
      return <SelectField {...base} value={String(value ?? '')} onChange={text(onChange)} options={field.options ?? []} disabled={disabled} autoFocus={autoFocus} />;
    case 'boolean':
      return <CheckboxField {...base} value={value === true} onChange={(next) => onChange(next)} />;
    case 'list':
      return <ListField {...base} value={String(value ?? '')} onChange={text(onChange)} />;
    case 'image':
      return <MediaField {...base} value={String(value ?? '')} onChange={text(onChange)} />;
    case 'category':
      return <ReferenceField {...base} reference="category" kind={field.kind} value={String(value ?? '')} onChange={text(onChange)} />;
    case 'social':
      return <ReferenceField {...base} reference="social" value={String(value ?? '')} onChange={text(onChange)} />;
    default:
      return null;
  }
}
