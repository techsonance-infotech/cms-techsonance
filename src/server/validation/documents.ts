import { z } from 'zod';

export const DEFAULT_DOCUMENT_CATEGORIES = [
  {
    name: 'Aadhaar Card',
    description: 'Government-issued national identity card (front & back)',
    isRequired: true,
    sortOrder: 1,
  },
  {
    name: 'PAN Card',
    description: 'Permanent Account Number or Tax Identification document',
    isRequired: true,
    sortOrder: 2,
  },
  {
    name: 'Resume / CV',
    description: 'Updated resume or curriculum vitae',
    isRequired: true,
    sortOrder: 3,
  },
  {
    name: 'Educational Certificate',
    description: 'Highest degree / diploma marksheets and passing certificates',
    isRequired: true,
    sortOrder: 4,
  },
  {
    name: 'Experience Certificate',
    description: 'Relieving or experience letter from previous employer (if applicable)',
    isRequired: false,
    sortOrder: 5,
  },
  {
    name: 'Address Proof',
    description: 'Current residential address verification document',
    isRequired: true,
    sortOrder: 6,
  },
  {
    name: 'Bank Passbook / Cancelled Cheque',
    description: 'Bank account proof for salary disbursement',
    isRequired: true,
    sortOrder: 7,
  },
] as const;

export const documentCategorySchema = z.object({
  name: z.string().trim().min(1, 'Document type name is required').max(255),
  description: z.string().trim().max(500).optional().nullable(),
  isRequired: z.boolean().optional().default(true),
  isActive: z.boolean().optional().default(true),
  sortOrder: z.number().int().min(0).max(1000).optional().default(10),
});

export const updateDocumentCategorySchema = z.object({
  id: z.number().int().positive(),
  name: z.string().trim().min(1).max(255).optional(),
  description: z.string().trim().max(500).optional().nullable(),
  isRequired: z.boolean().optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(1000).optional(),
});

export const employeeDocumentSchema = z.object({
  employeeId: z.number().int().positive(),
  categoryId: z.number().int().positive(),
  documentName: z.string().trim().min(1).max(255),
  fileUrl: z.string().trim().or(z.literal('')).optional().nullable(),
  expiryDate: z.string().date().optional().nullable().or(z.literal('')),
  verificationStatus: z.enum(['pending', 'verified', 'rejected']).optional().default('pending'),
  verifiedBy: z.number().int().positive().optional().nullable(),
  verifiedAt: z.string().datetime().optional().nullable(),
  rejectionReason: z.string().trim().optional().nullable(),
});

export const verifyDocumentSchema = z.object({
  id: z.number().int().positive(),
  verificationStatus: z.enum(['verified', 'rejected', 'pending']),
  rejectionReason: z.string().trim().max(1000).optional().nullable(),
}).refine(
  (d) => d.verificationStatus !== 'rejected' || Boolean(d.rejectionReason && d.rejectionReason.trim().length > 0),
  { message: 'Rejection reason is required when rejecting a document', path: ['rejectionReason'] }
);

export const documentShareSchema = z.object({
  documentId: z.number().int().positive(),
  expiresInHours: z.number().int().min(1).max(168).default(24),
});

export const documentLegalHoldSchema = z.object({
  documentId: z.number().int().positive(),
  isLegalHold: z.boolean(),
});

export const documentRollbackSchema = z.object({
  documentId: z.number().int().positive(),
  version: z.number().int().positive(),
});
