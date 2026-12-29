"use client";

import { useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";

export type SearchSelectOption = { value: string; label: string; disabled?: boolean };

export function normalizeSearchText(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/gu, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLocaleLowerCase("vi");
}

function normalize(value: string) {
  return normalizeSearchText(value);
}

export default function SearchSelect({
  name, value, onChange, options, placeholder = "Tìm hoặc chọn", searchLabel = "Tìm trong danh mục", disabled = false, required = false,
}: {
  name: string;
  value: string;
  onChange: (value: string) => void;
  options: SearchSelectOption[];
  placeholder?: string;
  searchLabel?: string;
  disabled?: boolean;
  required?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const selected = options.find(option => option.value === value);
  const filtered = useMemo(() => {
    const needle = normalize(query.trim());
    return options.filter(option => !needle || normalize(option.label).includes(needle));
  }, [options, query]);

  function choose(option: SearchSelectOption) {
    if (option.disabled) return;
    onChange(option.value);
    setQuery("");
    setOpen(false);
    inputRef.current?.setCustomValidity("");
  }

  return <div className="relative">
    <input type="hidden" name={name} value={value}/>
    <div className="relative">
      <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#a68e98]"/>
      <input
        ref={inputRef}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-label={searchLabel}
        aria-controls={`${name}-options`}
        autoComplete="off"
        required={required}
        disabled={disabled}
        value={open ? query : selected?.label ?? ""}
        placeholder={placeholder}
        onFocus={() => { setOpen(true); setQuery(""); }}
        onChange={event => {
          setQuery(event.target.value);
          setOpen(true);
          onChange("");
          event.currentTarget.setCustomValidity("Chọn một mục trong danh sách.");
        }}
        onKeyDown={event => {
          if (event.key === "Escape") { setOpen(false); setQuery(""); }
          if (event.key === "Enter" && open && filtered.length === 1 && !filtered[0].disabled) { event.preventDefault(); choose(filtered[0]); }
        }}
        onBlur={() => {
          window.setTimeout(() => {
            if (!value) inputRef.current?.setCustomValidity(required ? "Chọn một mục trong danh sách." : "");
            setOpen(false); setQuery("");
          }, 120);
        }}
        className="h-10 w-full rounded-lg border border-[#e8dfe3] bg-white pl-9 pr-10 text-sm outline-none focus:border-[#c77682] focus:ring-4 focus:ring-[#871827]/[.07] disabled:bg-[#f8f6f7]"
      />
      <ChevronDown size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#856f7a]"/>
    </div>
    {open && !disabled && <div id={`${name}-options`} role="listbox" className="absolute z-40 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border border-[#e8dfe3] bg-white p-1 shadow-xl">
      {filtered.length ? filtered.map(option => <button
        key={option.value}
        type="button"
        role="option"
        aria-selected={option.value === value}
        disabled={option.disabled}
        onMouseDown={event => event.preventDefault()}
        onClick={() => choose(option)}
        className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left text-sm text-[#493840] hover:bg-[#fbf4f6] disabled:cursor-not-allowed disabled:opacity-45"
      ><span>{option.label}</span>{option.value === value && <Check size={15} className="shrink-0 text-[#347958]"/>}</button>) : <p className="px-3 py-3 text-sm text-[#887780]">Không tìm thấy mục phù hợp.</p>}
    </div>}
  </div>;
}
