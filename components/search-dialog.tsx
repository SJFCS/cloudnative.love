"use client";

import { usePathname } from "fumadocs-core/framework";
import type { SortedResult } from "fumadocs-core/search";
import { experimental_useSearch as useSearch } from "fumadocs-core/search/client";
import type { StaticOptions } from "fumadocs-core/search/client/orama-static";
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
import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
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

type StaticClient = typeof import("fumadocs-core/search/client/orama-static").staticClient;

let staticClientPromise: Promise<StaticClient> | null = null;

function loadStaticClient() {
  if (!staticClientPromise) {
    staticClientPromise = import("fumadocs-core/search/client/orama-static")
      .then((module) => module.staticClient)
      .catch((error) => {
        staticClientPromise = null;
        throw error;
      });
  }

  return staticClientPromise;
}

function getRouteSection(pathname: string, locale: string): SearchSection | undefined {
  const localePrefix = locale === i18n.defaultLanguage ? "" : `/${locale}`;
  const docsUrl = `${localePrefix}/docs`;
  const blogUrl = `${localePrefix}/blog`;

  if (pathname === blogUrl || pathname.startsWith(`${blogUrl}/`)) return "blog";
  if (pathname === docsUrl || pathname.startsWith(`${docsUrl}/`)) return "docs";
}

function splitPageGroups(results: SortedResult[]) {
  const groups: SortedResult[][] = [];

  for (const result of results) {
    if (result.type === "page" || groups.length === 0) {
      groups.push([result]);
    } else {
      groups[groups.length - 1].push(result);
    }
  }

  return groups;
}

function mergeResults(groups: SortedResult[][], limit: number) {
  const results: SortedResult[] = [];
  const seen = new Set<string>();
  const pageGroups = groups.map(splitPageGroups);
  const maxLength = Math.max(0, ...pageGroups.map((group) => group.length));

  for (let index = 0; index < maxLength && results.length < limit; index++) {
    for (const group of pageGroups) {
      const pageGroup = group[index];
      if (!pageGroup) continue;

      for (const result of pageGroup) {
        const key = `${result.type}:${result.id}`;
        if (seen.has(key)) continue;

        seen.add(key);
        results.push(result);
        if (results.length >= limit) break;
      }
      if (results.length >= limit) break;
    }
  }

  return results;
}

function createTagClient({
  from,
  locale,
  allTags,
  anyTags,
}: {
  from: string;
  locale?: string;
  allTags: readonly string[];
  anyTags: readonly string[];
}) {
  const options: StaticOptions =
    anyTags.length < 2
      ? { from, locale, tag: [...allTags, ...anyTags] }
      : {
          from,
          locale,
          tag: [],
          search: {
            where: {
              and: [
                ...(locale ? [{ locale: { eq: locale } }] : []),
                ...(allTags.length > 0 ? [{ tags: { containsAll: [...allTags] } }] : []),
                { tags: { containsAny: [...anyTags] } },
              ],
            },
          },
        };

  return {
    search: async (query: string) => {
      const staticClient = await loadStaticClient();
      return staticClient(options).search(query);
    },
  };
}

interface SearchFilterMenuProps {
  label: string;
  selected: readonly string[];
  disabled?: boolean;
  multiple?: boolean;
  multiHint?: string;
  longPressHint?: string;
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
  longPressHint,
  placeholder,
  options,
  onChange,
}: SearchFilterMenuProps) {
  const [open, setOpen] = useState(false);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressStart = useRef<{ x: number; y: number } | null>(null);
  const longPressTriggered = useRef(false);

  useEffect(
    () => () => {
      if (longPressTimer.current !== null) clearTimeout(longPressTimer.current);
    },
    [],
  );

  function clearLongPress() {
    if (longPressTimer.current !== null) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    longPressStart.current = null;
  }

  function toggleItem(item: SearchFilterOption) {
    if (item.value === undefined) {
      onChange([]);
    } else if (selected.includes(item.value)) {
      onChange(selected.filter((value) => value !== item.value));
    } else {
      onChange([...selected, item.value]);
    }
  }

  function startLongPress(event: ReactPointerEvent<HTMLButtonElement>, item: SearchFilterOption) {
    if (!multiple) return;

    longPressTriggered.current = false;
    if (event.pointerType === "mouse") return;

    clearLongPress();
    longPressStart.current = { x: event.clientX, y: event.clientY };
    longPressTimer.current = setTimeout(() => {
      longPressTimer.current = null;
      longPressStart.current = null;
      longPressTriggered.current = true;
      toggleItem(item);
    }, 500);
  }

  function moveLongPress(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!longPressStart.current) return;

    const deltaX = event.clientX - longPressStart.current.x;
    const deltaY = event.clientY - longPressStart.current.y;
    if (Math.hypot(deltaX, deltaY) > 10) clearLongPress();
  }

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
                onPointerDown={(event) => startLongPress(event, item)}
                onPointerMove={moveLongPress}
                onPointerUp={clearLongPress}
                onPointerCancel={clearLongPress}
                onPointerLeave={clearLongPress}
                onContextMenu={(event) => {
                  if (multiple) event.preventDefault();
                }}
                onClick={(event) => {
                  if (longPressTriggered.current) {
                    longPressTriggered.current = false;
                    event.preventDefault();
                    return;
                  }

                  if (multiple && (event.ctrlKey || event.metaKey)) {
                    toggleItem(item);
                    return;
                  }

                  onChange(item.value === undefined ? [] : [item.value]);
                  setOpen(false);
                }}
                className={cn(
                  "flex w-full touch-manipulation select-none items-start gap-2 rounded-lg px-2 py-1.5 text-start",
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
          {multiple && (multiHint || longPressHint) && (
            <p className="mt-1 border-t border-fd-border/60 px-2 pt-1.5 text-[10px] text-fd-muted-foreground">
              {multiHint && <span className="pointer-coarse:hidden">{multiHint}</span>}
              {longPressHint && (
                <span className="hidden pointer-coarse:inline">{longPressHint}</span>
              )}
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
    <fieldset className="m-0 relative inline-flex min-w-0 items-center rounded-md border bg-fd-secondary/40 p-0.5 text-[10px] font-semibold tracking-wide">
      <legend className="sr-only">{copy.label}</legend>
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-y-0.5 left-0.5 w-9 rounded bg-fd-primary shadow-sm will-change-transform transition-transform duration-300 ease-out motion-reduce:transition-none",
          mode === "or" && "translate-x-9",
        )}
      />
      {searchFilterModes.map((item) => (
        <button
          key={item}
          type="button"
          aria-pressed={mode === item}
          title={copy[item]}
          onClick={() => onChange(item)}
          className={cn(
            "relative z-10 flex h-5 w-9 items-center justify-center rounded text-fd-muted-foreground",
            mode === item && "text-fd-primary-foreground",
          )}
        >
          {item.toUpperCase()}
        </button>
      ))}
    </fieldset>
  );
}

const filterModeHints = {
  and: {
    zh: {
      title: "AND 筛选",
      lines: ["文档匹配全部分类，博客匹配全部标签。", "若两者都涉及，结果合并为并集。"],
      emptyDocsNote: "AND 下选择多个分类时，文档结果为空。",
    },
    en: {
      title: "AND filter",
      lines: [
        "Docs match all categories, and blog posts match all tags.",
        "If both are involved, results are merged into a union.",
      ],
      emptyDocsNote: "Selecting multiple categories in AND mode returns no docs.",
    },
  },
  or: {
    zh: {
      title: "OR 筛选",
      lines: ["文档匹配任一分类，博客匹配任一标签。", "若两者都涉及，结果合并为并集。"],
    },
    en: {
      title: "OR filter",
      lines: [
        "Docs may match any category, and blog posts may match any tag.",
        "If both are involved, results are merged into a union.",
      ],
    },
  },
} as const;

const multiSelectHints = {
  zh: {
    keyboard: "按住 Ctrl/⌘ 点击可多选",
    touch: "长按条目可多选",
  },
  en: {
    keyboard: "Hold Ctrl/⌘ and click to select multiple",
    touch: "Long-press an item to select multiple",
  },
} as const;

function FilterModeHint({
  mode,
  locale,
  warn,
}: {
  mode: SearchFilterMode;
  locale?: string;
  warn?: boolean;
}) {
  const isZh = locale === "zh";
  const copy = filterModeHints[mode][isZh ? "zh" : "en"];

  return (
    <Popover>
      <PopoverTrigger
        type="button"
        aria-label={
          isZh ? `查看 ${mode.toUpperCase()} 筛选说明` : `Explain ${mode.toUpperCase()} filter`
        }
        className={cn(
          "inline-flex size-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-semibold",
          warn
            ? "border-fd-primary/30 bg-fd-primary/10 text-fd-primary"
            : "border-fd-border text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-accent-foreground",
        )}
      >
        {warn ? "!" : "?"}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 space-y-2 p-3">
        <p className="text-sm font-medium">{copy.title}</p>
        <ul className="list-disc space-y-1 ps-4 text-xs text-fd-muted-foreground">
          {copy.lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        {warn && "emptyDocsNote" in copy && (
          <p className="rounded-md border border-fd-primary/30 bg-fd-primary/10 px-2 py-1.5 text-xs font-medium text-fd-primary">
            {copy.emptyDocsNote}
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}

export default function DocsSearchDialog(props: SharedProps) {
  const { locale } = useI18n();
  const pathname = usePathname();
  const availableBlogTags = useBlogSearchTags();
  const filters = getSearchFilterConfig(locale);
  const multiSelectHint = multiSelectHints[locale === "zh" ? "zh" : "en"];
  const routeSection = getRouteSection(pathname, locale ?? i18n.defaultLanguage);
  const [section, setSection] = useState<SearchSection | undefined>(routeSection);
  const [variants, setVariants] = useState<SearchVariant[]>([]);
  const [selectedBlogTags, setSelectedBlogTags] = useState<string[]>([]);
  const [filterMode, setFilterMode] = useState<SearchFilterMode>("or");

  useEffect(() => {
    setSection(routeSection);
    setVariants([]);
    setSelectedBlogTags([]);
  }, [routeSection]);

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
      description:
        locale === "zh"
          ? `${tag.count} 篇博客`
          : `${tag.count} ${tag.count === 1 ? "blog post" : "blog posts"}`,
      value: tag.name,
    })),
  ] satisfies SearchFilterOption[];
  const hasVariants = variants.length > 0;
  const hasBlogTags = selectedBlogTags.length > 0;
  const docsActive = section === undefined ? hasVariants || !hasBlogTags : section !== "blog";
  const blogActive = section === undefined ? hasBlogTags || !hasVariants : section === "blog";
  const run = useMemo(() => {
    const variantFilters = variants;
    const blogTagFilters = selectedBlogTags;
    const docsBaseTags = section && section !== "blog" && section !== "docs" ? [section] : [];
    const clients = [
      ...(docsActive
        ? [
            createTagClient({
              from: "/api/search/docs.json",
              locale,
              allTags: filterMode === "and" ? [...docsBaseTags, ...variantFilters] : docsBaseTags,
              anyTags: filterMode === "or" ? variantFilters : [],
            }),
          ]
        : []),
      ...(blogActive
        ? [
            createTagClient({
              from: "/api/search/blog.json",
              locale,
              allTags: filterMode === "and" ? blogTagFilters : [],
              anyTags: filterMode === "or" ? blogTagFilters : [],
            }),
          ]
        : []),
    ];

    return async (query: string) => {
      if (clients.length === 0) return [];
      const results = await Promise.all(clients.map((client) => client.search(query)));
      return clients.length === 1 ? results[0] : mergeResults(results, 60);
    };
  }, [blogActive, docsActive, filterMode, locale, section, selectedBlogTags, variants]);
  const search = useSearch(run);

  function onSectionChange(value?: string) {
    const nextSection = value as SearchSection | undefined;
    setSection(nextSection);
    setVariants((current) =>
      nextSection === undefined || nextSection === "blog"
        ? current
        : current.filter((variant) => searchSectionVariants[nextSection].includes(variant)),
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
      <SearchDialogContent className="data-open:animate-none!">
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
              options={filters.section.options}
              onChange={(values) => onSectionChange(values[0])}
            />
            {section !== "blog" && (
              <SearchFilterMenu
                label={filters.variant.label}
                selected={variants}
                multiple
                multiHint={multiSelectHint.keyboard}
                longPressHint={multiSelectHint.touch}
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
                  multiHint={multiSelectHint.keyboard}
                  longPressHint={multiSelectHint.touch}
                  options={blogTagOptions}
                  onChange={setSelectedBlogTags}
                />
              </>
            )}
            <FilterModeToggle mode={filterMode} locale={locale} onChange={setFilterMode} />
            <FilterModeHint
              mode={filterMode}
              locale={locale}
              warn={filterMode === "and" && docsActive && variants.length > 1}
            />
          </div>
        </SearchDialogFooter>
      </SearchDialogContent>
    </SearchDialog>
  );
}
