import { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { MeetingUploadForm } from '../../../components/MeetingUploadForm.tsx';
import { useMeetingAnalysis } from '../hooks/useMeetingAnalysis.ts';
import type { MeetingIntelligencePageProps } from '../types/meeting.types.ts';
import { BriefApprovalBar } from '../components/BriefApprovalBar.tsx';
import { MeetingAnalysis } from '../components/MeetingAnalysis.tsx';
import { MeetingGapsSection } from '../components/MeetingGapsSection.tsx';
import { MeetingHeader } from '../components/MeetingHeader.tsx';
import { MeetingList } from '../components/MeetingList.tsx';
import { MeetingQuestionsSection } from '../components/MeetingQuestionsSection.tsx';
import {
  MeetingAnalysisProgress,
  MeetingStatus,
} from '../components/MeetingStatus.tsx';
import { TranscriptViewer } from '../components/TranscriptViewer.tsx';

export function MeetingIntelligencePage({
  projects,
  activeProjectId,
  meetings,
  activeMeeting,
  loadingMeetings,
  loadingMeetingDetail,
  uploading,
  analyzing,
  activeStage,
  completedStages,
  errorMessage,
  groqConfigured,
  reqTab: controlledReqTab,
  gapStatusFilter: controlledGapStatus,
  onChangeReqTab,
  onChangeGapStatusFilter,
  onUploadAndAnalyze,
  onReanalyzeMeeting,
  onSelectMeeting,
  onRefreshMeeting,
  onRequestDeleteMeeting,
  onUpdateQuestion,
  onDeleteQuestion,
  onUpdateGapStatus,
  onApplyUpdatesToBrief,
  onNotify,
  onOpenProjectBrief,
  onCreateProject,
}: MeetingIntelligencePageProps) {
  const [showUploadForm, setShowUploadForm] = useState(false);
  const [targetProjectId, setTargetProjectId] = useState<string>('');

  const {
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
  } = useMeetingAnalysis({
    activeMeeting,
    controlledReqTab,
    onChangeControlledReqTab: onChangeReqTab,
    controlledGapStatus,
    onChangeControlledGapStatus: onChangeGapStatusFilter,
  });

  const effectiveTargetProjectId =
    targetProjectId ||
    (activeMeeting?.projectId ? String(activeMeeting.projectId) : '') ||
    (activeProjectId ? String(activeProjectId) : '') ||
    (projects[0] ? String(projects[0].id) : '');

  useEffect(() => {
    if (!activeMeeting || !onRefreshMeeting) return;
    const isLive =
      activeMeeting.status === 'active' ||
      activeMeeting.status === 'capturing' ||
      activeMeeting.status === 'syncing' ||
      activeMeeting.status === 'sync_pending';
    if (!isLive) return;
    const timer = window.setInterval(() => {
      void onRefreshMeeting(activeMeeting.id);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [activeMeeting?.id, activeMeeting?.status, onRefreshMeeting]);

  if (analyzing) {
    return (
      <MeetingAnalysisProgress
        activeStage={activeStage}
        completedStages={completedStages}
      />
    );
  }

  if (showUploadForm || (!activeMeeting && !loadingMeetingDetail)) {
    return (
      <div className="space-y-6">
        <MeetingUploadForm
          projects={projects}
          defaultProjectId={activeProjectId}
          groqConfigured={groqConfigured}
          uploading={uploading}
          errorMessage={errorMessage}
          onSubmitUpload={async (input) => {
            await onUploadAndAnalyze(input);
            setShowUploadForm(false);
          }}
          onNotify={onNotify}
          onCancel={activeMeeting ? () => setShowUploadForm(false) : undefined}
        />

        <MeetingList
          meetings={meetings}
          onSelectMeeting={(meetingId) => {
            setShowUploadForm(false);
            onSelectMeeting(meetingId);
          }}
          onRequestDeleteMeeting={onRequestDeleteMeeting}
        />
      </div>
    );
  }

  if (loadingMeetingDetail || !activeMeeting) {
    return (
      <div className="max-w-5xl mx-auto py-10 px-6 space-y-4">
        <div className="h-8 w-72 rounded-lg bg-[#EDE9FE]/60 animate-pulse" />
        <div className="h-28 rounded-xl bg-white border border-[#E6E2EE] animate-pulse" />
        <div className="h-64 rounded-2xl bg-white border border-[#E6E2EE] animate-pulse" />
      </div>
    );
  }

  const linkedProject = activeMeeting.projectId
    ? projects.find((p) => p.id === activeMeeting.projectId) ?? null
    : null;

  return (
    <div className="max-w-[1220px] mx-auto py-6 px-4 sm:px-6 space-y-6">
      <MeetingHeader
        meetings={meetings}
        activeMeeting={activeMeeting}
        loadingMeetings={loadingMeetings}
        showTranscriptDrawer={showTranscriptDrawer}
        onSelectMeeting={(nextId) => {
          clearSelections();
          setHighlightedQuote(null);
          onSelectMeeting(nextId);
        }}
        onToggleTranscript={() => setShowTranscriptDrawer((prev) => !prev)}
        onReanalyze={onReanalyzeMeeting}
        onDelete={onRequestDeleteMeeting}
        onOpenUpload={() => setShowUploadForm(true)}
      />

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-4 flex items-start gap-3 text-sm text-[#991B1B]"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#B91C1C]" />
          <span>{errorMessage}</span>
        </div>
      )}

      <MeetingStatus
        meeting={activeMeeting}
        linkedProject={linkedProject}
        reqCounts={reqCounts}
        onReanalyze={onReanalyzeMeeting}
        onRefreshMeeting={(meetingId) => {
          if (onRefreshMeeting) {
            void onRefreshMeeting(meetingId);
          } else {
            void onSelectMeeting(meetingId);
          }
        }}
        onOpenProjectBrief={onOpenProjectBrief}
      />

      <TranscriptViewer
        open={showTranscriptDrawer}
        transcript={activeMeeting.transcript}
        captions={activeMeeting.captions}
        highlightedQuote={highlightedQuote}
        onClearHighlight={() => setHighlightedQuote(null)}
      />

      {activeMeeting.analysis && (
        <MeetingAnalysis
          reqTab={reqTab}
          reqCounts={reqCounts}
          categoriesForReqTab={categoriesForReqTab}
          categoryFilter={categoryFilter}
          visibleRequirements={visibleRequirements}
          actionItems={activeMeeting.actionItems}
          selectedReqIds={selectedReqIds}
          onChangeReqTab={setReqTab}
          onChangeCategoryFilter={setCategoryFilter}
          onToggleReqSelection={(id) =>
            setSelectedReqIds((prev) => toggleId(prev, id))
          }
          onTraceQuote={traceQuote}
        />
      )}

      {activeMeeting.analysis && (
        <MeetingGapsSection
          meetingId={activeMeeting.id}
          meetingTitle={activeMeeting.title}
          linkedProject={linkedProject}
          gaps={visibleGaps}
          dependencies={activeMeeting.analysis.requirementDependencies}
          gapTypeFilter={gapTypeFilter}
          gapSeverityFilter={gapSeverityFilter}
          gapStatusFilter={gapStatusFilter}
          selectedGapIds={selectedGapIds}
          onChangeGapTypeFilter={setGapTypeFilter}
          onChangeGapSeverityFilter={setGapSeverityFilter}
          onChangeGapStatusFilter={setGapStatusFilter}
          onToggleGapSelection={(id) =>
            setSelectedGapIds((prev) => toggleId(prev, id))
          }
          onUpdateGapStatus={onUpdateGapStatus}
        />
      )}

      {activeMeeting.analysis && (
        <MeetingQuestionsSection
          meetingId={activeMeeting.id}
          meetingTitle={activeMeeting.title}
          meetingDate={activeMeeting.meetingDate}
          allQuestions={activeMeeting.questions}
          visibleQuestions={visibleQuestions}
          questionPriorityFilter={questionPriorityFilter}
          questionStatusFilter={questionStatusFilter}
          selectedQIds={selectedQIds}
          onChangePriorityFilter={setQuestionPriorityFilter}
          onChangeStatusFilter={setQuestionStatusFilter}
          onToggleQuestionSelection={(id) =>
            setSelectedQIds((prev) => toggleId(prev, id))
          }
          onUpdateQuestion={onUpdateQuestion}
          onDeleteQuestion={onDeleteQuestion}
          onNotify={onNotify}
        />
      )}

      {activeMeeting.analysis && (
        <BriefApprovalBar
          meetingId={activeMeeting.id}
          projects={projects}
          effectiveTargetProjectId={effectiveTargetProjectId}
          selectedReqIds={selectedReqIds}
          selectedGapIds={selectedGapIds}
          selectedQIds={selectedQIds}
          updateHistory={activeMeeting.updateHistory}
          onChangeTargetProjectId={setTargetProjectId}
          onClearSelections={clearSelections}
          onApplyUpdatesToBrief={onApplyUpdatesToBrief}
          onOpenProjectBrief={onOpenProjectBrief}
          onCreateProject={onCreateProject}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
