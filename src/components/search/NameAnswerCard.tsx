import { useId, useState, type ReactNode } from 'react';
import type { AgencyAnswer, CodeAnswer, LawAnswer, NameAnswer, RegulationAnswer } from '../../types/nameLookup';
import { describeAgencyChange } from '../../utils/agencyChanges';
import { withoutThe } from '../../utils/civicPrimitives';
import { EVIDENCE_LABELS, lookupKeyOf } from '../../utils/nameLookup';
import { formatRecordDate } from '../../utils/recordDates';
import { ActionDestination } from '../ActionDestination';
import { Card } from '../ui/Card';
import { ShowMore } from '../ui/ShowMore';
import { SourceLine } from '../ui/SourceLine';
import { GlossaryText } from '../ui/TermDef';

const NAMES_SHOWN = 6;
const SUBJECTS_SHOWN = 8;

function AnswerHeading({ children }: { children: ReactNode }) {
  return (
    <h2 data-testid="name-answer-heading" className="font-editorial font-normal text-xl sm:text-2xl text-ink text-balance">
      {children}
    </h2>
  );
}

function LawForms({ answer }: { answer: LawAnswer }) {
  const shown = answer.otherNames.slice(0, NAMES_SHOWN);
  const hidden = answer.otherNames.length - shown.length;
  const forms = [
    { label: 'Name in the U.S. Code index', values: [answer.name], strong: true },
    { label: 'Also called', values: hidden > 0 ? [...shown, `and ${hidden} more`] : shown },
    { label: 'Also listed here, may be another law', values: answer.listedUnder ?? [] },
    { label: 'Public law number', values: answer.publicLaw ? [answer.publicLaw] : [], mono: true },
    { label: 'Where the U.S. Code has it', values: answer.usCode ? [answer.usCode] : [], mono: true },
    { label: 'Statutes at Large', values: answer.statutesAtLarge ? [answer.statutesAtLarge] : [], mono: true },
  ].filter(({ values }) => values.length > 0);
  return (
    <dl className="mt-4 divide-y divide-line-subtle border-y border-line-subtle">
      {forms.map(({ label, values, strong, mono }) => (
        <div key={label} className="grid gap-x-6 gap-y-0.5 py-2.5 sm:grid-cols-4">
          <dt className="text-sm text-ink-muted">{label}</dt>
          {values.map((value) => (
            <dd key={value} className={`text-base text-ink sm:col-span-3 sm:col-start-2 ${strong ? 'font-semibold' : ''} ${mono ? 'font-mono' : ''}`.trim()}>
              {value}
            </dd>
          ))}
        </div>
      ))}
    </dl>
  );
}

function AgencyChanges({ answer }: { answer: AgencyAnswer }) {
  return (
    <ol className="mt-4 divide-y divide-line-subtle border-y border-line-subtle">
      {answer.changes.map(({ date, from, to }) => (
        <li key={`${date}|${to.join('|')}`} className="grid gap-x-6 gap-y-0.5 py-2.5 sm:grid-cols-4">
          <time dateTime={date} className="text-sm text-ink-muted">{formatRecordDate(date)}</time>
          <p className="text-base text-ink sm:col-span-3">
            {describeAgencyChange({ from, to })}
          </p>
        </li>
      ))}
    </ol>
  );
}

function RegulationSubjects({ answer }: { answer: RegulationAnswer }) {
  const listId = useId();
  const [shown, setShown] = useState(SUBJECTS_SHOWN);
  return (
    <>
      <ul id={listId} className="mt-4 divide-y divide-line-subtle border-y border-line-subtle">
        {answer.subjects.slice(0, shown).map(({ label, topicId, parts }) => (
          <li key={label} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-0.5 py-1.5">
            <ActionDestination destination={topicId ? { kind: 'topic', topicId } : { kind: 'none' }} text={label} />
            <span className="text-sm text-ink-muted">
              {parts === 1 ? 'Only this part' : `Shared by ${parts.toLocaleString('en-US')} parts`}
            </span>
          </li>
        ))}
      </ul>
      <ShowMore
        className="mt-3"
        listId={listId}
        shown={Math.min(shown, answer.subjects.length)}
        total={answer.subjects.length}
        initial={SUBJECTS_SHOWN}
        noun={['subject', 'subjects']}
        listName={answer.citation}
        onChange={setShown}
      />
    </>
  );
}

function CodeMeanings({ answer }: { answer: CodeAnswer }) {
  return (
    <ul className="mt-4 grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
      {answer.meanings.map(({ title, detail }) => (
        <li key={title} className="border-t border-line pt-3">
          <h3 className="text-base font-semibold text-ink">{title}</h3>
          <p className="mt-1 text-sm text-ink-secondary">{detail}</p>
        </li>
      ))}
    </ul>
  );
}

/** The heading and first sentence, which say why these words lead here. */
function describe(answer: NameAnswer, query: string): { heading: string; lead: string } {
  const typed = query.trim();
  const isOwnName = lookupKeyOf(typed) === lookupKeyOf(answer.name);
  switch (answer.kind) {
    case 'law': {
      // Only initials lead here without being in the list.
      const earlier = answer.listedUnder?.find((name) => lookupKeyOf(name) === lookupKeyOf(typed));
      if (earlier) {
        return {
          heading: `The U.S. Code index lists the ${withoutThe(earlier)} under the ${withoutThe(answer.name)}`,
          lead: 'The two may not be the same law. The index does not say whether the act was renamed or replaced.',
        };
      }
      const asListed = answer.otherNames.find((name) => lookupKeyOf(name) === lookupKeyOf(typed)) ?? typed.toUpperCase();
      return {
        heading: isOwnName ? answer.name : `${asListed} is the ${withoutThe(answer.name)}`,
        lead: 'One law, written in different ways. Each of these means the same law.',
      };
    }
    case 'agency': {
      const { changes, name, shortName } = answer;
      const first = formatRecordDate(changes[0].date);
      return {
        heading: isOwnName ? name : `${shortName ?? typed} is the short name of the ${withoutThe(name)}`,
        lead: changes.length === 1
          ? `Its work passed to another name on ${first}. Look for records under each name.`
          : `Its work has changed names or hands ${changes.length} times since ${first}. Look for records under each name.`,
      };
    }
    case 'regulation':
      return {
        heading: `${answer.citation}: ${answer.name}`,
        lead: 'One part of the federal rule book. These are its official subjects.',
      };
    case 'code':
      return {
        heading: `${answer.name} can mean ${answer.meanings.length} different things`,
        lead: 'The code alone does not say which. The list or column where you found it does.',
      };
  }
}

const PAGE_LINK_TEXT = {
  law: 'See everything about this law',
  agency: 'See everything about this agency',
  regulation: 'See this part and its rules',
} as const;

function AnswerBody({ answer }: { answer: NameAnswer }) {
  switch (answer.kind) {
    case 'law':
      return <LawForms answer={answer} />;
    case 'agency':
      return <AgencyChanges answer={answer} />;
    case 'regulation':
      return <RegulationSubjects answer={answer} />;
    case 'code':
      return <CodeMeanings answer={answer} />;
  }
}

/** What the reader's words stand for, above the search results. Several answers are all shown. */
export function NameAnswerCards({ answers, query }: { answers: readonly NameAnswer[]; query: string }) {
  if (answers.length === 0) return null;
  return (
    <div className="mb-8 space-y-4" data-testid="name-answers">
      {answers.length > 1 && (
        <p className="text-sm text-ink-secondary">{`“${query.trim()}” stands for more than one thing.`}</p>
      )}
      {answers.map((answer, i) => {
        const { heading, lead } = describe(answer, query);
        return (
          <Card key={`${answer.kind}|${answer.name}|${i}`}>
            <AnswerHeading>{heading}</AnswerHeading>
            <p className="mt-2 max-w-prose text-base text-ink-secondary">{lead}</p>
            <AnswerBody answer={answer} />
            <p className="mt-4 text-sm text-ink-secondary">
              <strong className="font-semibold text-ink">{EVIDENCE_LABELS[answer.evidence.basis]}.</strong>{' '}
              <GlossaryText text={answer.evidence.detail} />
            </p>
            <SourceLine sourceTable={answer.evidence.sourceTable} />
            {answer.kind !== 'code' && (
              <p className="mt-3">
                <ActionDestination destination={answer.page} text={answer.name} className="text-sm font-semibold">
                  {PAGE_LINK_TEXT[answer.kind]}
                </ActionDestination>
              </p>
            )}
          </Card>
        );
      })}
    </div>
  );
}
