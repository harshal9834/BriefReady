import { useMemo, useState } from 'react';
import type {
  ClarificationPriority,
  GapStatus,
  MeetingDetailRecord,
  ReqTabId,
  RequirementGapType,
} from '../types/meeting.types.ts';
import { computeRequirementCounts } from '../utils/meetingFormatters.ts';

interface UseMeetingAnalysisOptions {
  activeMeeting: MeetingDetailRecord | null;
  controlledReqTab?: ReqTabId;
  onChangeControlledReqTab?: (tab: ReqTabId) => void;
  controlledGapStatus?: 'all' | GapStatus;
  onChangeControlledGapStatus?: (status: 'all' | GapStatus) => void;
}

export function useMeetingAnalysis({
  activeMeeting,
  controlledReqTab,
  onChangeControlledReqTab,
  controlledGapStatus,
  onChangeControlledGapStatus,
}: UseMeetingAnalysisOptions) {
  const [localReqTab, setLocalReqTab] = useState<ReqTabId>('confirmed');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [gapTypeFilter, setGapTypeFilter] = useState<'all' | RequirementGapType>(
    'all'
  );
  const [gapSeverityFilter, setGapSeverityFilter] = useState<
    'all' | ClarificationPriority
  >('all');
  const [localGapStatusFilter, setLocalGapStatusFilter] = useState<
    'all' | GapStatus
  >('all');
  const [questionPriorityFilter, setQuestionPriorityFilter] = useState<
    'all' | ClarificationPriority
  >('all');
  const [questionStatusFilter, setQuestionStatusFilter] = useState<
    'all' | 'pending' | 'resolved'
  >('all');

  const [showTranscriptDrawer, setShowTranscriptDrawer] = useState(false);
  const [highlightedQuote, setHighlightedQuote] = useState<string | null>(null);

  const [selectedReqIds, setSelectedReqIds] = useState<number[]>([]);
  const [selectedGapIds, setSelectedGapIds] = useState<number[]>([]);
  const [selectedQIds, setSelectedQIds] = useState<number[]>([]);

  const reqTab = controlledReqTab ?? localReqTab;
  const setReqTab = (next: ReqTabId) => {
    if (onChangeControlledReqTab) onChangeControlledReqTab(next);
    else setLocalReqTab(next);
    setCategoryFilter('All');
  };

  const gapStatusFilter = controlledGapStatus ?? localGapStatusFilter;
  const setGapStatusFilter = (next: 'all' | GapStatus) => {
    if (onChangeControlledGapStatus) onChangeControlledGapStatus(next);
    else setLocalGapStatusFilter(next);
  };

  const reqCounts = useMemo(
    () => computeRequirementCounts(activeMeeting),
    [activeMeeting]
  );

  const categoriesForReqTab = useMemo(() => {
    if (reqTab === 'action_items') return ['All'];
    const items = (activeMeeting?.requirements ?? []).filter(
      (r) => r.classification === reqTab
    );
    const cats = Array.from(new Set(items.map((i) => i.category).filter(Boolean)));
    return ['All', ...cats];
  }, [activeMeeting, reqTab]);

  const visibleRequirements = useMemo(() => {
    if (reqTab === 'action_items') return [];
    const items = (activeMeeting?.requirements ?? []).filter(
      (r) => r.classification === reqTab
    );
    if (categoryFilter === 'All') return items;
    return items.filter((i) => i.category === categoryFilter);
  }, [activeMeeting, reqTab, categoryFilter]);

  const visibleGaps = useMemo(() => {
    return (activeMeeting?.gaps ?? []).filter((g) => {
      if (gapTypeFilter !== 'all' && g.gapType !== gapTypeFilter) return false;
      if (gapSeverityFilter !== 'all' && g.severity !== gapSeverityFilter)
        return false;
      if (gapStatusFilter !== 'all' && g.status !== gapStatusFilter) return false;
      return true;
    });
  }, [activeMeeting, gapTypeFilter, gapSeverityFilter, gapStatusFilter]);

  const visibleQuestions = useMemo(() => {
    return (activeMeeting?.questions ?? []).filter((q) => {
      if (
        questionPriorityFilter !== 'all' &&
        q.priority !== questionPriorityFilter
      )
        return false;
      if (questionStatusFilter !== 'all' && q.status !== questionStatusFilter)
        return false;
      return true;
    });
  }, [activeMeeting, questionPriorityFilter, questionStatusFilter]);

  const toggleId = (list: number[], id: number) =>
    list.includes(id) ? list.filter((item) => item !== id) : [...list, id];

  const clearSelections = () => {
    setSelectedReqIds([]);
    setSelectedGapIds([]);
    setSelectedQIds([]);
  };

  const traceQuote = (quote: string) => {
    setShowTranscriptDrawer(true);
    setHighlightedQuote(quote);
  };

  return {
    reqTab,
    setReqTab,
    categoryFilter,
    setCategoryFilter,
    gapTypeFilter,
    setGapTypeFilter,
    gapSeverityFilter,
    setGapSeverityFilter,
    gapStatusFilter,
    setGapStatusFilter,
    questionPriorityFilter,
    setQuestionPriorityFilter,
    questionStatusFilter,
    setQuestionStatusFilter,
    showTranscriptDrawer,
    setShowTranscriptDrawer,
    highlightedQuote,
    setHighlightedQuote,
    traceQuote,
    selectedReqIds,
    setSelectedReqIds,
    selectedGapIds,
    setSelectedGapIds,
    selectedQIds,
    setSelectedQIds,
    toggleId,
    clearSelections,
    reqCounts,
    categoriesForReqTab,
    visibleRequirements,
    visibleGaps,
    visibleQuestions,
  };
}
