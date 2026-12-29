/** Congress, rules, courts and the words used for counting. */
import type { GlossaryEntry } from '../../types/glossary.ts';

export const GOVERNMENT_TERMS: GlossaryEntry[] = [
  {
    term: 'Congress number',
    definition: 'Each Congress lasts two years, beginning on January 3 of an odd-numbered year, numbered from the 1st Congress in 1789.',
    prosePattern: '\\b\\d{1,3}(?:st|nd|rd|th) Congress\\b(?! \\(\\d{4})',
  },
  {
    term: 'Cloture',
    definition: 'A Senate vote to end debate so that a final vote can happen. Most bills need 60 votes for it. Nominations need a simple majority.',
  },
  {
    term: 'Roll-call vote',
    definition: 'A vote in which each member’s choice is recorded by name.',
    forms: ['roll call vote', 'roll call'],
  },
  {
    term: 'Voice vote',
    definition: 'A vote taken by calling out yes or no. No record is kept of how each member voted.',
  },
  {
    term: 'Unanimous consent',
    definition: 'A way to act without a vote when no member present objects.',
  },
  {
    term: 'Cosponsor',
    definition: 'A member who formally signs on to support a bill that another member introduced.',
  },
  {
    term: 'Markup',
    definition: 'A committee meeting where members debate a bill, change it and vote on whether to send it on.',
  },
  {
    term: 'Placed on calendar',
    definition: 'The bill can now be taken up by the full House or Senate. It does not mean that a vote is scheduled.',
    forms: ['placed on the calendar', 'placed on Senate Legislative Calendar'],
  },
  {
    term: 'Reported',
    definition: 'The version that a committee sent to the full House or Senate.',
    prosePattern: '\\bReported \\((?:House|Senate)\\)',
  },
  {
    term: 'Engrossed',
    definition: 'The official text of a bill or amendment as passed by one chamber of Congress.',
    prosePattern: '\\b[Ee]ngrossed(?: amendment| bill)?\\b',
  },
  {
    term: 'Enrolled bill',
    definition: 'The final text that both chambers of Congress passed, as sent to the president.',
  },
  {
    term: 'Ranking member',
    definition: 'The lead member of the minority party on a committee.',
  },
  {
    term: 'Joint resolution',
    definition: 'A measure that becomes law the same way a bill does. It is also used to propose constitutional amendments, which go to the states instead of the president.',
  },
  {
    term: 'Concurrent resolution',
    definition: 'A measure both chambers agree to that does not go to the president and does not become law.',
  },
  {
    term: 'Veto',
    definition: 'The president’s refusal to sign a bill. Congress can still make it law with a two-thirds vote in each chamber.',
    forms: ['vetoes', 'vetoed'],
  },
  {
    term: 'Public law',
    definition: 'A bill that became law and applies to everyone. Public Law 119-21 is the 21st one of the 119th Congress.',
  },
  {
    term: 'U.S. Code',
    definition: 'The general, lasting laws of the United States, arranged by subject.',
    forms: ['United States Code'],
  },
  {
    term: 'Statutes at Large',
    definition: 'The official record of every law Congress passed, in the order they passed.',
  },
  {
    term: 'Popular name',
    definition: 'The everyday name of a law, such as the Clean Air Act, as opposed to its number.',
    forms: ['popular act name'],
  },
  {
    term: 'Bioguide ID',
    definition: 'The permanent ID that Congress’s biographical directory gives each member.',
    forms: ['Bioguide'],
  },
  {
    term: 'Office allowance',
    definition: 'What each House member gets for the year to run an office: staff pay, travel, rent and mail. It is not the member’s own pay.',
    forms: ['House office allowance', 'Members’ Representational Allowance'],
  },
  {
    term: 'Scorecard',
    definition: 'A rating of lawmakers by an advocacy group, based on votes the group chose. It shows how often they agreed with that group.',
  },
  {
    term: 'Proposed rule',
    definition: 'A draft regulation that an agency publishes so the public can comment. It is not in force.',
  },
  {
    term: 'Final rule',
    definition: 'A regulation that an agency has adopted. It has the force of law from its effective date.',
  },
  {
    term: 'Interim final rule',
    definition: 'A regulation that takes effect without waiting for public comments. The agency may revise it after reading them.',
  },
  {
    term: 'Direct final rule',
    definition: 'A regulation the agency expects no one to oppose. It takes effect on a set date unless the agency gets objections.',
  },
  {
    term: 'Comment period',
    definition: 'The time during which anyone can send an agency their views on a proposed rule.',
  },
  {
    term: 'Docket',
    definition: 'The file that holds the documents of one rule or one court case.',
  },
  {
    term: 'Proceeding',
    definition: 'The FCC’s file for one issue or application. It holds the comments and other papers sent in about it.',
    prosePattern: '\\bFCC proceedings?\\b|\\b[Pp]roceeding number\\b|^Proceedings?$',
  },
  {
    term: 'White House review',
    definition: 'Before an agency publishes an important rule, the White House’s regulatory office, OIRA, reads the draft and can ask for changes.',
    forms: ['White House rule review', 'regulatory review'],
  },
  {
    term: 'Economically significant',
    definition: 'A White House label for a rule expected to have a large effect on the economy, generally $100 million or more a year.',
  },
  {
    term: 'Unified Agenda',
    definition: 'The government’s list, published twice a year, of the rules that agencies are working on.',
  },
  {
    term: 'Open recommendation',
    definition: 'A fix the GAO told an agency to make that has not been fully carried out or closed.',
  },
  {
    term: 'Priority recommendation',
    definition: 'An open GAO recommendation that the GAO says the head of the agency should give special attention to.',
    forms: ['GAO priority', 'priority open item', 'priority open recommendation'],
  },
  {
    term: 'Sanctions',
    definition: 'Limits the U.S. puts on dealing with certain countries, people or companies, such as freezing what they own here.',
    prosePattern: '\\bU\\.S\\. sanctions\\b|\\bunder sanctions\\b|^Sanctions\\b',
  },
  {
    term: 'Precedent',
    definition: 'A past ruling that courts follow when they decide later cases.',
  },
  {
    term: 'Dissent',
    definition: 'A judge’s written disagreement with the decision of the court’s majority.',
  },
  {
    term: 'Senior status',
    definition: 'A form of semi-retirement for federal judges. They can keep hearing cases, and their seat opens for a new judge.',
  },
  {
    term: 'Magistrate judge',
    definition: 'A judge whom a federal district court appoints for a limited term to handle parts of its cases. The president does not nominate them.',
  },
  {
    term: 'ABA rating',
    definition: 'The American Bar Association’s view of how qualified a nominee is to be a judge.',
  },
  {
    term: 'Chapter 7 bankruptcy',
    definition: 'A bankruptcy in which what the debtor owns is sold to pay the people it owes.',
    prosePattern: '\\bChapter 7\\b(?= (?:bankruptc|cases?\\b|filings?\\b|petitions?\\b))',
  },
  {
    term: 'Chapter 11 bankruptcy',
    definition: 'A bankruptcy in which a company usually keeps operating while it works out a plan to pay what it owes.',
    prosePattern: '\\bChapter 11\\b(?= (?:bankruptc|cases?\\b|filings?\\b|petitions?\\b))',
  },
  {
    term: 'Section edits',
    definition: 'Sections of a bill that were added, removed or reworded between two published versions.',
    forms: ['section change', 'section-level change', 'section edit'],
  },
  {
    term: 'Median',
    definition: 'The middle value: half are higher and half are lower. A few very large values do not pull it up the way they pull up an average.',
  },
  {
    term: 'Median household income',
    definition: 'The income that half of all households are above and half are below.',
  },
  {
    term: 'Margin of error',
    definition: 'How far the true figure is likely to be from a survey’s estimate, in either direction.',
  },
];
