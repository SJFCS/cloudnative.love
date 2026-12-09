"use client";

import { useFetchSearch } from "fumadocs-core/search/client";
import {
  SearchDialog,
  SearchDialogClose,
  SearchDialogContent,
  SearchDialogFooter,
  SearchDialogHeader,
  SearchDialogIcon,
  SearchDialogInput,
  SearchDialogList,
  SearchDialogOverlay,
  type SharedProps,
} from "fumadocs-ui/components/dialog/search";
import { useI18n } from "fumadocs-ui/contexts/i18n";
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/cn";
import {
  getSearchFilterConfig,
  type SearchFilterOption,
  type SearchSection,
  type SearchVariant,
  searchSectionVariants,
} from "@/lib/search-filter";

interface SearchFilterMenuProps {
  label: string;
  value?: SearchSection | SearchVariant;
  disabled?: boolean;
  placeholder?: string;
  options: readonly SearchFilterOption[];
  onChange: (value?: SearchSection | SearchVariant) => void;
}

function SearchFilterMenu({
  label,
  value,
  disabled = false,
  placeholder,
  options,
  onChange,
}: SearchFilterMenuProps) {
  const [open, setOpen] = useState(false);
  const selected = options.find((item) => item.value === value);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        disabled={disabled}
        className={cn(
          buttonVariants({ variant: "ghost", size: "sm" }),
          "-mx-1.5 min-w-0",
          disabled && "opacity-50",
        )}
      >
        <span className="text-fd-muted-foreground/80">{label}</span>
        <span className="truncate">{disabled ? placeholder : selected?.name}</span>
        {!disabled && <ChevronDown className="size-3.5 shrink-0 text-fd-muted-foreground" />}
      </PopoverTrigger>
      {!disabled && (
        <PopoverContent align="start" className="flex flex-col gap-1 p-1">
          {options.map((item) => {
            const isSelected = item.value === value;

            return (
              <button
                key={item.value ?? "all"}
                type="button"
                onClick={() => {
                  onChange(item.value);
                  setOpen(false);
                }}
                className={cn(
                  "rounded-lg px-2 py-1.5 text-start",
                  isSelected
                    ? "bg-fd-primary/10 text-fd-primary"
                    : "hover:bg-fd-accent hover:text-fd-accent-foreground",
                )}
              >
                <p className="mb-0.5 font-medium">{item.name}</p>
                <p className="text-xs opacity-70">{item.description}</p>
              </button>
            );
          })}
        </PopoverContent>
      )}
    </Popover>
  );
}

export default function DocsSearchDialog(props: SharedProps) {
  const { locale } = useI18n();
  const filters = getSearchFilterConfig(locale);
  const [section, setSection] = useState<SearchSection>();
  const [variant, setVariant] = useState<SearchVariant>();

  const tags = [section, variant].filter(
    (tag): tag is SearchSection | SearchVariant => tag !== undefined,
  );
  const availableSections = variant
    ? filters.section.options.filter(
        (item) => item.value === undefined || searchSectionVariants[item.value].includes(variant),
      )
    : filters.section.options;
  const availableVariants = section
    ? filters.variant.options.filter(
        (item) => item.value === undefined || searchSectionVariants[section].includes(item.value),
      )
    : filters.variant.options;
  const variantDisabled = section !== undefined && searchSectionVariants[section].length === 0;
  const search = useFetchSearch({
    locale,
    tag: tags.length > 0 ? tags : undefined,
  });

  function onSectionChange(value?: SearchSection | SearchVariant) {
    setSection(value as SearchSection | undefined);
    if (value && variant && !searchSectionVariants[value as SearchSection].includes(variant)) {
      setVariant(undefined);
    }
  }

  function onVariantChange(value?: SearchSection | SearchVariant) {
    setVariant(value as SearchVariant | undefined);
    if (value && section && !searchSectionVariants[section].includes(value as SearchVariant)) {
      setSection(undefined);
    }
  }

  return (
    <SearchDialog {...search} {...props}>
      <SearchDialogOverlay />
      <SearchDialogContent>
        <SearchDialogHeader>
          <SearchDialogIcon />
          <SearchDialogInput />
          <SearchDialogClose />
        </SearchDialogHeader>
        <SearchDialogList />
        <SearchDialogFooter className="flex flex-row flex-wrap items-center gap-2">
          <div className="me-auto flex flex-wrap items-center gap-2">
            <span className="text-xs text-fd-muted-foreground/80">{filters.label}</span>
            <SearchFilterMenu
              label={filters.section.label}
              value={section}
              options={availableSections}
              onChange={onSectionChange}
            />
            <SearchFilterMenu
              label={filters.variant.label}
              value={variant}
              disabled={variantDisabled}
              placeholder={locale === "zh" ? "无分类" : "No categories"}
              options={availableVariants}
              onChange={onVariantChange}
            />
          </div>
        </SearchDialogFooter>
      </SearchDialogContent>
    </SearchDialog>
  );
}
