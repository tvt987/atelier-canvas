import type { CollaboratorCursor, DocumentState } from '../types/canvas';

const COLLABORATOR_ACTIVITIES = [
  'Auditing 8px grid rhythm',
  'Tuning cubic Bezier handle',
  'Checking APCA Lc contrast',
  'Verifying Boolean union seam',
  'Syncing OKLCH token ramp',
];

const LINH_WAYPOINTS: ReadonlyArray<{ x: number; y: number }> = [
  { x: 560, y: 315 },
  { x: 525, y: 245 },
  { x: 585, y: 370 },
  { x: 495, y: 290 },
];

const MINH_WAYPOINTS: ReadonlyArray<{ x: number; y: number }> = [
  { x: 185, y: 392 },
  { x: 265, y: 335 },
  { x: 145, y: 350 },
  { x: 240, y: 405 },
];

export function computeCoDesignerStep(
  _doc: DocumentState,
  stepIndex: number,
  active: boolean,
): CollaboratorCursor {
  const pt = LINH_WAYPOINTS[Math.abs(stepIndex) % LINH_WAYPOINTS.length];
  return {
    id: 'co-designer-linh',
    name: 'Linh',
    role: 'Lead',
    initials: 'LN',
    color: '#0891B2',
    x: pt.x,
    y: pt.y,
    activity: COLLABORATOR_ACTIVITIES[Math.abs(stepIndex) % COLLABORATOR_ACTIVITIES.length],
    active,
  };
}

export function computeSecondaryCoDesigner(
  _doc: DocumentState,
  stepIndex: number,
  active: boolean,
): CollaboratorCursor {
  const pt = MINH_WAYPOINTS[Math.abs(stepIndex) % MINH_WAYPOINTS.length];
  return {
    id: 'co-designer-minh',
    name: 'Minh',
    role: 'Systems',
    initials: 'MN',
    color: '#4F46E5',
    x: pt.x,
    y: pt.y,
    activity: COLLABORATOR_ACTIVITIES[(Math.abs(stepIndex) + 2) % COLLABORATOR_ACTIVITIES.length],
    active,
  };
}
