import { z } from 'zod';

export const MAX_MESSAGE_LENGTH = 2000;
export const CATEGORIES = ['idea', 'problem', 'question', 'other'] as const;
/** A tool's name as the chart knows it: `fib-retracement`, `indicator:rsi`, `ai-ask`. */
const toolSchema = z.string().regex(/^[a-z0-9:-]{2,40}$/);

export const feedbackSchema = z
  .object({
    /** `form` is the support page; `tool` is the helper asking after a tool was used. */
    source: z.enum(['form', 'tool']),
    category: z.enum(CATEGORIES).optional(),
    tool: toolSchema.optional(),
    rating: z.enum(['up', 'down']).optional(),
    message: z.string().trim().max(MAX_MESSAGE_LENGTH).optional(),
  })
  .refine((f) => (f.source === 'form' ? Boolean(f.message) : Boolean(f.tool && f.rating)), {
    message: 'Write a message, or say which tool and how it went',
  });
export type FeedbackBody = z.infer<typeof feedbackSchema>;

export const messageSchema = z.object({ body: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH) });
/** A new ticket: what it is about, and the first message describing the problem. */
export const MAX_SUBJECT_LENGTH = 120;
export const createTicketSchema = z.object({ subject: z.string().trim().min(3, 'Give the ticket a short title').max(MAX_SUBJECT_LENGTH), body: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH) });
export type CreateTicketBody = z.infer<typeof createTicketSchema>;
export type MessageBody = z.infer<typeof messageSchema>;

export const contactSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().pipe(z.email().max(254)),
  message: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH),
  /** A field people never see. Only a form-filling bot puts something in it. */
  website: z.string().max(200).optional(),
});
export type ContactBody = z.infer<typeof contactSchema>;

// The questions live in the app; here only the shape and size of what may be stored is fixed.
const answerSchema = z.union([z.string().max(1000), z.array(z.string().max(30)).max(20), z.number().int().min(0).max(10)]);
export const surveySchema = z.object({
  answers: z
    .record(z.string().regex(/^[a-z-]{2,30}$/), answerSchema)
    .refine((answers) => Object.keys(answers).length >= 1 && Object.keys(answers).length <= 30, 'Answer at least one question'),
  website: z.string().max(200).optional(),
});
export type SurveyBody = z.infer<typeof surveySchema>;
