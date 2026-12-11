"use client";

import { usePathname } from "fumadocs-core/framework";
import type { SortedResult } from "fumadocs-core/search";
import { experimental_useSearch as useSearch } from "fumadocs-core/search/client";
import { staticClient } from "fumadocs-core/search/client/orama-static";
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
import { Check, ChevronDown } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useBlogSearchTags } from "@/components/blog-search-tags";
import { buttonVariants } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/cn";
import { i18n } from "@/lib/i18n";
import {
  getSearchFilterConfig,
  type SearchFilterMode,
  type SearchFilterOption,
  type SearchSection,
  type SearchVariant,
  searchFilterModes,
  searchSectionVariants,
} from "@/lib/search-filter";

function getRouteSection(pathname: string, locale: string): SearchSection | undefined {
  const localePrefix = locale === i18n.defaultLanguage ? "" : `/${locale}`;
  const docsUrl = `${localePrefix}/docs`;
  const blogUrl = `${localePrefix}/blog`;

  if (pathname === blogUrl || pathname.startsWith(`${blogUrl}/`)) return "blog";
  if (pathname === docsUrl || pathname.startsWith(`${docsUrl}/`)) return "docs";
}

function mergeResults(groups: SortedResult[][], limit: number) {
  const results: SortedResult[] = [];
  const seen = new Set<string>();
  const maxLength = Math.max(0, ...groups.map((group) => group.length));

  for (let index = 0; index < maxLength && results.length < limit; index++) {
    for (const group of groups) {
      const result = group[index];
      if (!result) continue;

      const key = `${result.type}:${result.id}`;
      if (seen.has(key)) continue;

      seen.add(key);
      results.push(result);
      if (results.length >= limit) break;
    }
  }

  return results;
}

interface SearchFilterMenuProps {
  label: string;
  selected: readonly string[];
  disabled?: boolean;
  multiple?: boolean;
  multiHint?: string;
  placeholder?: string;
  options: readonly SearchFilterOption[];
  onChange: (values: string[]) => void;
}

function SearchFilterMenu({
  label,
  selected,
  disabled = false,
  multiple = false,
  multiHint,
  placeholder,
  options,
  onChange,
}: SearchFilterMenuProps) {
  const [open, setOpen] = useState(false);
  const selectedOptions = selected
    .map((value) => options.find((item) => item.value === value))
    .filter((option) => option !== undefined);
  const display =
    selectedOptions.length === 0
      ? options.find((item) => item.value === undefined)?.name
      : selectedOptions.length === 1
        ? selectedOptions[0].name
        : `${selectedOptions[0].name} +${selectedOptions.length - 1}`;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        disabled={disabled}
        className={cn(
          buttonVariants({ variant: "ghost", size: "sm" }),
          "-mx-1.5 min-w-0",
          disabled && "opacity-50",
        )}
        title={multiple ? multiHint : undefined}
      >
        <span className="text-fd-muted-foreground/80">{label}</span>
        <span className="truncate">{disabled ? placeholder : display}</span>
        {!disabled && <ChevronDown className="size-3.5 shrink-0 text-fd-muted-foreground" />}
      </PopoverTrigger>
      {!disabled && (
        <PopoverContent align="start" className="flex flex-col gap-1 p-1">
          {options.map((item) => {
            const isSelected =
              item.value === undefined ? selected.length === 0 : selected.includes(item.value);

            return (
              <button
                key={item.value ?? "all"}
                type="button"
                onClick={(event) => {
                  if (multiple && (event.ctrlKey || event.metaKey)) {
                    if (item.value === undefined) {
                      onChange([]);
                    } else if (selected.includes(item.value)) {
                      onChange(selected.filter((value) => value !== item.value));
                    } else {
                      onChange([...selected, item.value]);
                    }
                    return;
                  }

                  onChange(item.value === undefined ? [] : [item.value]);
                  setOpen(false);
                }}
                className={cn(
                  "flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-start",
                  isSelected
                    ? "bg-fd-primary/10 text-fd-primary"
                    : "hover:bg-fd-accent hover:text-fd-accent-foreground",
                )}
              >
                <span className="min-w-0 flex-1">
                  <p className="mb-0.5 font-medium">{item.name}</p>
                  <p className="text-xs opacity-70">{item.description}</p>
                </span>
                <Check className={cn("mt-0.5 size-3.5 shrink-0", !isSelected && "invisible")} />
              </button>
            );
          })}
          {multiple && multiHint && (
            <p className="mt-1 border-t border-fd-border/60 px-2 pt-1.5 text-[10px] text-fd-muted-foreground">
              {multiHint}
            </p>
          )}
        </PopoverContent>
      )}
    </Popover>
  );
}

function FilterModeToggle({
  mode,
  locale,
  onChange,
}: {
  mode: SearchFilterMode;
  locale?: string;
  onChange: (mode: SearchFilterMode) => void;
}) {
  const copy =
    locale === "zh"
      ? {
          label: "筛选组合方式",
          and: "同时满足所有已选分类和标签",
          or: "满足任一已选分类或标签",
        }
      : {
          label: "Filter combination",
          and: "Match all selected categories and tags",
          or: "Match any selected category or tag",
        };

  return (
    <fieldset className="m-0 inline-flex min-w-0 items-center gap-0.5 rounded-md border bg-fd-secondary/40 p-0.5 text-[10px] font-semibold tracking-wide">
      <legend className="sr-only">{copy.label}</legend>
      {searchFilterModes.map((item) => (
        <button
          key={item}
          type="button"
          aria-pressed={mode === item}
          title={copy[item]}
          onClick={() => onChange(item)}
          className={cn(
            "rounded px-1.5 py-0.5 transition-colors",
            mode === item
              ? "bg-fd-primary text-fd-primary-foreground shadow-sm"
              : "text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-accent-foreground",
          )}
        >
          {item.toUpperCase()}
        </button>
      ))}
    </fieldset>
  );
}

export default function DocsSearchDialog(props: SharedProps) {
  const { locale } = useI18n();
  const pathname = usePathname();
  const availableBlogTags = useBlogSearchTags();
  const filters = getSearchFilterConfig(locale);
  const routeSection = getRouteSection(pathname, locale ?? i18n.defaultLanguage);
  const docsOnly = routeSection === "docs";
  const [section, setSection] = useState<SearchSection | undefined>(routeSection);
  const [variants, setVariants] = useState<SearchVariant[]>([]);
  const [selectedBlogTags, setSelectedBlogTags] = useState<string[]>([]);
  const [filterMode, setFilterMode] = useState<SearchFilterMode>("or");

  useEffect(() => {
    setSection(routeSection);
    setVariants([]);
    setSelectedBlogTags([]);
  }, [routeSection]);

  const tags = Array.from(new Set([...(docsOnly ? ["docs"] : []), ...(section ? [section] : [])]));
  const filterTags = Array.from(new Set([...variants, ...selectedBlogTags]));
  const sectionOptions =
    variants.length > 0
      ? filters.section.options.filter(
          (item) =>
            item.value === undefined ||
            variants.every((variant) =>
              searchSectionVariants[item.value as SearchSection].includes(variant),
            ),
        )
      : filters.section.options;
  const availableSections = sectionOptions
    .filter((item) => !docsOnly || item.value !== "blog")
    .map((item) =>
      docsOnly && item.value === undefined
        ? {
            ...item,
            description: locale === "zh" ? "显示全部文档" : "Search all documentation",
          }
        : item,
    );
  const availableVariants = section
    ? filters.variant.options.filter(
        (item) =>
          item.value === undefined ||
          searchSectionVariants[section].includes(item.value as SearchVariant),
      )
    : filters.variant.options;
  const variantDisabled = section !== undefined && searchSectionVariants[section].length === 0;
  const showBlogTags =
    availableBlogTags.length > 0 && (section === undefined || section === "blog");
  const blogTagOptions = [
    {
      name: locale === "zh" ? "不限" : "Any",
      description: locale === "zh" ? "不按博客标签筛选" : "Do not filter by blog tag",
      value: undefined,
    },
    ...availableBlogTags.map((tag) => ({
      name: tag.name,
      description: locale === "zh" ? "按博客标签筛选" : "Filter by blog tag",
      value: tag.slug,
    })),
  ] satisfies SearchFilterOption[];
  const tagKey = tags.join(",");
  const filterTagKey = filterTags.join(",");
  const run = useMemo(() => {
    const baseTags = tagKey.length > 0 ? tagKey.split(",") : [];
    const filters = filterTagKey.length > 0 ? filterTagKey.split(",") : [];
    const tagGroups =
      filters.length === 0
        ? [baseTags]
        : filterMode === "or"
          ? filters.map((filter) => [...baseTags, filter])
          : [[...baseTags, ...filters]];
    const clients = tagGroups.map((tag) =>
      staticClient({
        from: "/api/search.json",
        locale,
        tag,
      }),
    );

    return async (query: string) => {
      const results = await Promise.all(clients.map((client) => client.search(query)));
      return clients.length === 1 ? results[0] : mergeResults(results, 60);
    };
  }, [filterMode, filterTagKey, locale, tagKey]);
  const search = useSearch(run);

  function onSectionChange(value?: string) {
    const nextSection = value as SearchSection | undefined;
    setSection(nextSection);
    setSelectedBlogTags([]);
    setVariants((current) =>
      current.filter(
        (variant) => !nextSection || searchSectionVariants[nextSection].includes(variant),
      ),
    );
  }

  function onVariantsChange(values: string[]) {
    const nextVariants = values as SearchVariant[];
    setVariants(nextVariants);
    if (
      section &&
      nextVariants.some((variant) => !searchSectionVariants[section].includes(variant))
    ) {
      setSection(undefined);
    }
  }

  return (
    <SearchDialog {...search} {...props}>
      <SearchDialogOverlay />
      <SearchDialogContent>
        <SearchDialogHeader>
          <SearchDialogIcon />
          <SearchDialogInput
            type="search"
            name="site-search"
            autoComplete="off"
            data-bwignore="true"
          />
          <SearchDialogClose />
        </SearchDialogHeader>
        <SearchDialogList />
        <SearchDialogFooter className="flex flex-row flex-wrap items-center gap-2">
          <div className="me-auto flex flex-wrap items-center gap-2">
            <span className="text-xs text-fd-muted-foreground/80">{filters.label}</span>
            <SearchFilterMenu
              label={filters.section.label}
              selected={section ? [section] : []}
              options={availableSections}
              onChange={(values) => onSectionChange(values[0])}
            />
            {section !== "blog" && (
              <SearchFilterMenu
                label={filters.variant.label}
                selected={variants}
                multiple
                multiHint={
                  locale === "zh"
                    ? "按住 Ctrl/⌘ 点击可多选"
                    : "Hold Ctrl/⌘ and click to select multiple"
                }
                disabled={variantDisabled}
                placeholder={locale === "zh" ? "无分类" : "No categories"}
                options={availableVariants}
                onChange={onVariantsChange}
              />
            )}
            {showBlogTags && (
              <>
                {section !== "blog" && <span aria-hidden className="h-4 w-px bg-fd-border/80" />}
                <SearchFilterMenu
                  label={locale === "zh" ? "标签" : "Tag"}
                  selected={selectedBlogTags}
                  multiple
                  multiHint={
                    locale === "zh"
                      ? "按住 Ctrl/⌘ 点击可多选"
                      : "Hold Ctrl/⌘ and click to select multiple"
                  }
                  options={blogTagOptions}
                  onChange={setSelectedBlogTags}
                />
              </>
            )}
            <FilterModeToggle mode={filterMode} locale={locale} onChange={setFilterMode} />
          </div>
        </SearchDialogFooter>
      </SearchDialogContent>
    </SearchDialog>
  );
}
