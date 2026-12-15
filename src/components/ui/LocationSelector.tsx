"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Loader2, Search, X } from "lucide-react";
import {
  GetCity,
  GetCountries,
  GetState,
} from "react-country-state-city";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/api-client";

type Country = Awaited<ReturnType<typeof GetCountries>>[number];
type State = Awaited<ReturnType<typeof GetState>>[number];
type City = Awaited<ReturnType<typeof GetCity>>[number];

// Module-level caches so react-country-state-city JSON payloads load at most once per session
let cachedCountriesPromise: Promise<Country[]> | null = null;
const cachedStatesMap = new Map<number, Promise<State[]>>();
const cachedCitiesMap = new Map<string, Promise<City[]>>();

function fetchCountriesCached(): Promise<Country[]> {
  if (!cachedCountriesPromise) {
    cachedCountriesPromise = GetCountries().catch(() => {
      cachedCountriesPromise = null;
      return [];
    });
  }
  return cachedCountriesPromise;
}

function fetchStatesCached(countryId: number): Promise<State[]> {
  let pending = cachedStatesMap.get(countryId);
  if (!pending) {
    pending = GetState(countryId).catch(() => {
      cachedStatesMap.delete(countryId);
      return [];
    });
    cachedStatesMap.set(countryId, pending);
  }
  return pending;
}

function fetchCitiesCached(countryId: number, stateId: number): Promise<City[]> {
  const key = `${countryId}:${stateId}`;
  let pending = cachedCitiesMap.get(key);
  if (!pending) {
    pending = GetCity(countryId, stateId).catch(() => {
      cachedCitiesMap.delete(key);
      return [];
    });
    cachedCitiesMap.set(key, pending);
  }
  return pending;
}

interface DropdownOption {
  key: string | number;
  label: string;
  searchText: string;
  prefix?: string;
}

function SearchableCombobox({
  label,
  value,
  placeholder,
  disabled,
  loading,
  options,
  allowCustom,
  onSelect,
}: {
  label: string;
  value: string;
  placeholder: string;
  disabled?: boolean;
  loading?: boolean;
  options: DropdownOption[];
  allowCustom?: boolean;
  onSelect: (nextValue: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      requestAnimationFrame(() => {
        menuRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      });
    }
  }, [open]);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    window.addEventListener("mousedown", handleOutsideClick);
    return () => window.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options.slice(0, 150);
    return options
      .filter((opt) => opt.searchText.toLowerCase().includes(q))
      .slice(0, 150);
  }, [options, query]);

  const trimmedQuery = query.trim();
  const hasExactMatch = useMemo(() => {
    const lower = trimmedQuery.toLowerCase();
    return Boolean(
      lower && options.some((opt) => opt.label.toLowerCase() === lower)
    );
  }, [options, trimmedQuery]);

  const selectedOpt = useMemo(() => {
    const lower = value.trim().toLowerCase();
    if (!lower) return null;
    return options.find((o) => o.label.toLowerCase() === lower) ?? null;
  }, [options, value]);

  return (
    <div ref={containerRef} className="relative space-y-1.5">
      <Label>{label}</Label>
      <div className="relative">
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            if (disabled) return;
            setOpen((prev) => {
              const next = !prev;
              if (next) {
                setQuery("");
                setTimeout(() => inputRef.current?.focus(), 0);
              }
              return next;
            });
          }}
          className={cn(
            "flex h-9 w-full items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-1.5 text-left text-sm text-foreground shadow-xs transition focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:cursor-not-allowed disabled:opacity-50",
            open && "border-indigo-500 ring-2 ring-indigo-500/20"
          )}
        >
          <span className={cn("truncate", !value && "text-muted-foreground")}>
            {value ? (
              <>
                {selectedOpt?.prefix ? `${selectedOpt.prefix} ` : ""}
                {value}
              </>
            ) : (
              placeholder
            )}
          </span>
          <span className="flex shrink-0 items-center gap-1">
            {loading && (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
            )}
            {value && !disabled && (
              <span
                role="button"
                tabIndex={-1}
                aria-label={`Clear ${label}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect("");
                  setOpen(false);
                }}
                className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-3 w-3" />
              </span>
            )}
            <ChevronDown className="h-4 w-4 opacity-60" />
          </span>
        </button>

        {open && !disabled && (
          <div
            ref={menuRef}
            className="absolute left-0 top-full z-[110] mt-1 w-full overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-xl"
          >
            <div className="flex items-center gap-1.5 border-b border-border px-2.5 py-2">
              <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setOpen(false);
                  if (e.key === "Enter" && filtered.length === 1) {
                    e.preventDefault();
                    onSelect(filtered[0].label);
                    setOpen(false);
                  } else if (
                    e.key === "Enter" &&
                    allowCustom &&
                    trimmedQuery &&
                    !hasExactMatch &&
                    filtered.length === 0
                  ) {
                    e.preventDefault();
                    onSelect(trimmedQuery);
                    setOpen(false);
                  }
                }}
                placeholder={`Search ${label.toLowerCase()}...`}
                className="w-full bg-transparent text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
              />
            </div>

            <div className="max-h-56 overflow-y-auto p-1">
              {loading && options.length === 0 ? (
                <div className="flex items-center justify-center gap-2 py-4 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Loading...
                </div>
              ) : filtered.length === 0 ? (
                <div className="space-y-1 p-2 text-center text-xs text-muted-foreground">
                  <p>No matching {label.toLowerCase()} found.</p>
                  {allowCustom && trimmedQuery && !hasExactMatch && (
                    <button
                      type="button"
                      onClick={() => {
                        onSelect(trimmedQuery);
                        setOpen(false);
                      }}
                      className="mt-1 inline-flex items-center rounded-lg bg-indigo-600/15 px-2.5 py-1 text-xs font-semibold text-indigo-600 hover:bg-indigo-600/25 dark:text-indigo-300"
                    >
                      Use &ldquo;{trimmedQuery}&rdquo;
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {filtered.map((opt) => {
                    const isSelected =
                      opt.label.toLowerCase() === value.trim().toLowerCase();
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => {
                          onSelect(opt.label);
                          setOpen(false);
                        }}
                        className={cn(
                          "flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition hover:bg-indigo-500/10 hover:text-indigo-600 dark:hover:text-indigo-300",
                          isSelected &&
                            "bg-indigo-500/12 font-semibold text-indigo-600 dark:text-indigo-300"
                        )}
                      >
                        <span className="truncate">
                          {opt.prefix ? `${opt.prefix} ` : ""}
                          {opt.label}
                        </span>
                        {isSelected && <Check className="h-3.5 w-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                  {allowCustom && trimmedQuery && !hasExactMatch && (
                    <button
                      type="button"
                      onClick={() => {
                        onSelect(trimmedQuery);
                        setOpen(false);
                      }}
                      className="mt-1 flex w-full items-center rounded-lg border-t border-border px-2.5 py-1.5 text-left text-xs font-medium text-indigo-600 hover:bg-muted dark:text-indigo-400"
                    >
                      Use custom: &ldquo;{trimmedQuery}&rdquo;
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export interface LocationValue {
  country: string;
  state: string;
  city: string;
}

export function LocationSelector({
  country,
  state,
  city,
  onChange,
  className,
}: {
  country: string;
  state: string;
  city: string;
  onChange: (next: LocationValue) => void;
  className?: string;
}) {
  const [countries, setCountries] = useState<Country[]>([]);
  const [loadingCountries, setLoadingCountries] = useState(true);

  const [statesState, setStatesState] = useState<{
    countryId: number | null;
    items: State[];
    loadingFor: number | null;
  }>({ countryId: null, items: [], loadingFor: null });

  const [citiesState, setCitiesState] = useState<{
    key: string | null;
    items: City[];
    loadingFor: string | null;
  }>({ key: null, items: [], loadingFor: null });

  useEffect(() => {
    let active = true;
    void fetchCountriesCached().then((list) => {
      if (!active) return;
      setCountries(list);
      setLoadingCountries(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const selectedCountry = useMemo(() => {
    const q = country.trim().toLowerCase();
    if (!q) return null;
    return (
      countries.find(
        (c) =>
          c.name.toLowerCase() === q ||
          c.iso2.toLowerCase() === q ||
          c.iso3.toLowerCase() === q
      ) ?? null
    );
  }, [countries, country]);

  const selectedCountryId = selectedCountry?.id ?? null;

  useEffect(() => {
    if (!selectedCountryId) return;
    let active = true;
    void fetchStatesCached(selectedCountryId).then((list) => {
      if (!active) return;
      setStatesState({
        countryId: selectedCountryId,
        items: list,
        loadingFor: null,
      });
    });
    return () => {
      active = false;
    };
  }, [selectedCountryId]);

  const states = useMemo(
    () =>
      selectedCountryId && statesState.countryId === selectedCountryId
        ? statesState.items
        : [],
    [selectedCountryId, statesState]
  );

  const loadingStates = Boolean(
    selectedCountryId && statesState.countryId !== selectedCountryId
  );

  const selectedState = useMemo(() => {
    const q = state.trim().toLowerCase();
    if (!q) return null;
    return (
      states.find(
        (s) =>
          s.name.toLowerCase() === q || s.state_code.toLowerCase() === q
      ) ?? null
    );
  }, [states, state]);

  const selectedStateId = selectedState?.id ?? null;
  const cityLookupKey =
    selectedCountryId && selectedStateId
      ? `${selectedCountryId}:${selectedStateId}`
      : null;

  useEffect(() => {
    if (!selectedCountryId || !selectedStateId || !cityLookupKey) return;
    let active = true;
    void fetchCitiesCached(selectedCountryId, selectedStateId).then((list) => {
      if (!active) return;
      setCitiesState({
        key: cityLookupKey,
        items: list,
        loadingFor: null,
      });
    });
    return () => {
      active = false;
    };
  }, [selectedCountryId, selectedStateId, cityLookupKey]);

  const cities = useMemo(
    () =>
      cityLookupKey && citiesState.key === cityLookupKey
        ? citiesState.items
        : [],
    [cityLookupKey, citiesState]
  );

  const loadingCities = Boolean(
    cityLookupKey && citiesState.key !== cityLookupKey
  );

  const countryOptions = useMemo<DropdownOption[]>(
    () =>
      countries.map((c) => ({
        key: c.id,
        label: c.name,
        searchText: `${c.name} ${c.iso2} ${c.iso3}`,
        prefix: c.emoji,
      })),
    [countries]
  );

  const stateOptions = useMemo<DropdownOption[]>(
    () =>
      states.map((s) => ({
        key: s.id,
        label: s.name,
        searchText: `${s.name} ${s.state_code}`,
      })),
    [states]
  );

  const cityOptions = useMemo<DropdownOption[]>(
    () =>
      cities.map((ct) => ({
        key: ct.id,
        label: ct.name,
        searchText: ct.name,
      })),
    [cities]
  );

  return (
    <div className={cn("grid gap-4 sm:grid-cols-3", className)}>
      <SearchableCombobox
        label="Country"
        value={country}
        placeholder="Select country"
        loading={loadingCountries}
        options={countryOptions}
        onSelect={(nextCountry) =>
          onChange({ country: nextCountry, state: "", city: "" })
        }
      />
      <SearchableCombobox
        label="State"
        value={state}
        placeholder={
          !country ? "Select country first" : "Select state"
        }
        disabled={!country}
        loading={loadingStates}
        options={stateOptions}
        allowCustom={states.length === 0}
        onSelect={(nextState) =>
          onChange({ country, state: nextState, city: "" })
        }
      />
      <SearchableCombobox
        label="City"
        value={city}
        placeholder={
          !country
            ? "Select country first"
            : !state && states.length > 0
              ? "Select state first"
              : "Select city"
        }
        disabled={!country || (!state && states.length > 0)}
        loading={loadingCities}
        options={cityOptions}
        allowCustom
        onSelect={(nextCity) => onChange({ country, state, city: nextCity })}
      />
    </div>
  );
}
