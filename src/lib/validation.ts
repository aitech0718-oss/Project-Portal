import { z } from 'zod';

export const universalLoginSchema = z.object({
  identifier: z.string().trim().min(3, 'Enter your institutional email, register number, or faculty ID.'),
  password: z.string().min(6, 'Password must be at least 6 characters.'),
});

export const studentLoginSchema = z.object({
  teamId: z.string().trim().min(2, 'Enter your assigned Team ID (e.g. TEAM-2026-001).'),
  registerNumber: z.string().trim().min(4, 'Enter your university Register Number.'),
});

export const emailPasswordLoginSchema = z.object({
  email: z.string().trim().email('Enter a valid institutional email address.'),
  password: z.string().min(6, 'Password must be at least 6 characters.'),
});

export const reviewerLoginSchema = z.object({
  credential: z.string().trim().min(3, 'Enter your reviewer email or reviewer credential ID.'),
  password: z.string().min(6, 'Password must be at least 6 characters.'),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Enter your registered institutional email address.'),
});

export const resetPasswordSchema = z
  .object({
    password: z.string().min(8, 'Password must be at least 8 characters.'),
    confirmPassword: z.string().min(8, 'Confirm your new password.'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

export const sdgSubmissionSchema = z.object({
  sdg_number: z.coerce.number().int().min(1).max(17),
  sdg_title: z.string().trim().min(3, 'Select an SDG goal.'),
  description: z.string().trim().min(20, 'Provide at least 20 characters explaining SDG alignment.'),
  alignment_notes: z.string().trim().optional(),
});

export const publicationSchema = z.object({
  title: z.string().trim().min(5, 'Enter the publication title.'),
  authors: z.string().trim().min(3, 'List the authors.'),
  venue: z.string().trim().min(3, 'Enter the journal or conference name.'),
  publication_type: z.enum(['journal', 'conference', 'book_chapter', 'patent', 'preprint']),
  publication_date: z.string().optional(),
  doi_or_url: z.string().trim().optional(),
});

export const projectSchema = z.object({
  project_code: z.string().trim().min(3, 'Enter a unique project code (e.g. PRJ-2026-010).'),
  title: z.string().trim().min(5, 'Enter the project title.'),
  domain: z.string().trim().min(2, 'Enter the technical domain.'),
  sdg_goal: z.string().trim().optional(),
  description: z.string().trim().min(15, 'Provide a clear project description.'),
  abstract: z.string().trim().optional(),
  is_exclusive: z.boolean().default(true),
  max_teams: z.coerce.number().int().min(1).max(10).default(1),
});

export const instructionSchema = z.object({
  title: z.string().trim().min(3, 'Enter an instruction title.'),
  content: z.string().trim().min(10, 'Provide detailed instructions.'),
  is_important: z.boolean().default(false),
  target_team_ids: z.array(z.string()).default([]),
});

export const supportRequestSchema = z.object({
  subject: z.string().trim().min(5, 'Enter a brief subject.'),
  category: z.string().trim().min(2, 'Select a category.'),
  description: z.string().trim().min(15, 'Describe the issue in detail.'),
});

export const REVIEW_CRITERIA_MAP: Record<
  0 | 1 | 2 | 3,
  Array<{ key: string; label: string; max: number }>
> = {
  0: [
    { key: 'novelty', label: 'Novelty', max: 10 },
    { key: 'abstract', label: 'Abstract', max: 8 },
    { key: 'sdg', label: 'SDG Alignment', max: 7 },
  ],
  1: [
    { key: 'feasibility', label: 'Feasibility', max: 10 },
    { key: 'methodology', label: 'Proposed Methodology', max: 10 },
    { key: 'background', label: 'Background', max: 10 },
    { key: 'literature_survey', label: 'Literature Survey', max: 10 },
    { key: 'reference_paper', label: 'Reference Paper', max: 10 },
  ],
  2: [
    { key: 'feasibility', label: 'Feasibility', max: 10 },
    { key: 'methodology', label: 'Proposed Methodology', max: 10 },
    { key: 'background', label: 'Background', max: 10 },
    { key: 'literature_survey', label: 'Literature Survey', max: 10 },
    { key: 'reference_paper', label: 'Reference Paper', max: 10 },
  ],
  3: [
    { key: 'feasibility', label: 'Feasibility', max: 10 },
    { key: 'methodology', label: 'Proposed Methodology', max: 10 },
    { key: 'background', label: 'Background', max: 10 },
    { key: 'literature_survey', label: 'Literature Survey', max: 10 },
    { key: 'reference_paper', label: 'Reference Paper', max: 10 },
  ],
};

export const SDG_GOALS = [
  { number: 1, title: 'No Poverty' },
  { number: 2, title: 'Zero Hunger' },
  { number: 3, title: 'Good Health and Well-being' },
  { number: 4, title: 'Quality Education' },
  { number: 5, title: 'Gender Equality' },
  { number: 6, title: 'Clean Water and Sanitation' },
  { number: 7, title: 'Affordable and Clean Energy' },
  { number: 8, title: 'Decent Work and Economic Growth' },
  { number: 9, title: 'Industry, Innovation and Infrastructure' },
  { number: 10, title: 'Reduced Inequalities' },
  { number: 11, title: 'Sustainable Cities and Communities' },
  { number: 12, title: 'Responsible Consumption and Production' },
  { number: 13, title: 'Climate Action' },
  { number: 14, title: 'Life Below Water' },
  { number: 15, title: 'Life on Land' },
  { number: 16, title: 'Peace, Justice and Strong Institutions' },
  { number: 17, title: 'Partnerships for the Goals' },
];
