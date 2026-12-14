import {
  Button,
  buttonVariants,
  cn,
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  Kbd,
  Tabs,
  TabsList,
  TabsTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@rainforest-dev/rainforest-react';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  KeyboardIcon,
  SearchIcon,
  SparklesIcon,
} from 'lucide-react';
import type { MouseEvent, ReactNode } from 'react';

import type { BackLink, Level } from '@/lib';

const LEVELS: { value: Level; label: string }[] = [
  { value: 'year', label: '年' },
  { value: 'month', label: '月' },
  { value: 'day', label: '日' },
];

type Props = {
  level: Level;
  hrefs: Record<Level, string>;
  back?: BackLink | undefined;
  onJump: () => void;
  onKeys: () => void;
  onStep?: ((delta: -1 | 1) => void) | undefined;
  stepHrefs?:
    { prev?: string | undefined; next?: string | undefined } | undefined;
};

function IconTip({
  label,
  tip,
  onClick,
  href,
  className,
  children,
}: {
  label: string;
  tip: ReactNode;
  onClick: (e: MouseEvent) => void;
  href?: string | undefined;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          href ? (
            <a
              href={href}
              aria-label={label}
              onClick={onClick}
              className={cn(
                buttonVariants({ variant: 'ghost', size: 'icon' }),
                className,
              )}
            />
          ) : (
            <Button
              variant="ghost"
              size="icon"
              aria-label={label}
              className={className}
              onClick={onClick}
            />
          )
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{tip}</TooltipContent>
    </Tooltip>
  );
}

export function TopBar({
  level,
  hrefs,
  back,
  onJump,
  onKeys,
  onStep,
  stepHrefs,
}: Props) {
  return (
    <header
      // html's scroll-padding-top covers the bar itself, so Chromium scrolls the page to reveal any control in it that gains focus.
      className="border-border bg-background/90 h-(--app-bar-h) **:-scroll-mt-(--app-bar-h) sticky top-0 z-[15] -mx-4 mb-6 flex items-center gap-3 border-b px-4 backdrop-blur-md"
      style={{ viewTransitionName: 'app-bar' }}
    >
      <a
        href="/"
        className={cn('text-heading font-semibold', back && 'max-sm:hidden')}
      >
        回憶
      </a>
      {back && (
        <a
          href={back.href}
          aria-label={back.ariaLabel}
          className={cn(
            buttonVariants({ variant: 'ghost', size: 'sm' }),
            'tabular-nums',
          )}
        >
          {back.label}
        </a>
      )}
      <Tabs value={level}>
        <TabsList aria-label="縮放">
          {LEVELS.map(({ value, label }) => (
            <TabsTrigger
              key={value}
              value={value}
              nativeButton={false}
              render={<a href={hrefs[value]} />}
            >
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      {onStep && (
        <div className="flex items-center">
          <IconTip
            label="前一天"
            tip={
              <>
                前一天 <Kbd>k</Kbd>
              </>
            }
            href={stepHrefs?.prev && `/day/${stepHrefs.prev}`}
            onClick={(e) => {
              e.preventDefault();
              onStep(-1);
            }}
          >
            <ChevronLeftIcon />
          </IconTip>
          <IconTip
            label="後一天"
            tip={
              <>
                後一天 <Kbd>j</Kbd>
              </>
            }
            href={stepHrefs?.next && `/day/${stepHrefs.next}`}
            onClick={(e) => {
              e.preventDefault();
              onStep(1);
            }}
          >
            <ChevronRightIcon />
          </IconTip>
        </div>
      )}
      <div className="flex-1" />
      <InputGroup className="relative hidden w-56 sm:flex">
        <InputGroupAddon>
          <SearchIcon />
        </InputGroupAddon>
        <InputGroupInput
          readOnly
          tabIndex={-1}
          aria-hidden
          placeholder="跳至日期"
        />
        <InputGroupAddon align="inline-end">
          <Kbd>/</Kbd>
        </InputGroupAddon>
        <button
          type="button"
          aria-label="跳至日期"
          onClick={onJump}
          className="focus-visible:ring-ring absolute inset-0 rounded-lg outline-none focus-visible:ring-2"
        />
      </InputGroup>
      <IconTip
        label="跳至日期"
        tip="跳至日期"
        onClick={onJump}
        className="sm:hidden"
      >
        <SearchIcon />
      </IconTip>
      <IconTip
        label="助理"
        tip="問助理，或請它做一個畫面"
        href="/assistant"
        onClick={() => undefined}
        // The phone bar is full; the assistant is a desk-sized page anyway.
        className="max-sm:hidden"
      >
        <SparklesIcon />
      </IconTip>
      <IconTip label="鍵盤快速鍵" tip="按 ? 看所有快速鍵" onClick={onKeys}>
        <KeyboardIcon />
      </IconTip>
    </header>
  );
}
