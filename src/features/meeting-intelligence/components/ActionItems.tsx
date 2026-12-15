import type { MeetingActionItemRecord } from '../../../types/meetings.ts';

interface ActionItemsProps {
  actionItems: MeetingActionItemRecord[];
}

export function ActionItems({ actionItems }: ActionItemsProps) {
  if (actionItems.length === 0) {
    return (
      <div className="p-10 text-center text-sm text-[#64748B]">
        No explicit action items were stated in this meeting transcript.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="border-b border-[#E6E2EE] bg-[#FAF9FC] text-xs font-semibold text-[#475569]">
            <th className="py-3 px-5">Action Item</th>
            <th className="py-3 px-4">Responsible</th>
            <th className="py-3 px-4">Deadline</th>
            <th className="py-3 px-4">Speaker / Timestamp</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#E6E2EE] text-sm">
          {actionItems.map((item) => (
            <tr key={item.id} className="hover:bg-[#FAF9FC]/70">
              <td className="py-3.5 px-5 align-top space-y-1">
                <div className="font-medium text-[#0F172A]">{item.task}</div>
                {item.evidenceQuote && (
                  <div className="text-xs font-mono text-[#64748B]">
                    &ldquo;{item.evidenceQuote}&rdquo;
                  </div>
                )}
              </td>
              <td className="py-3.5 px-4 align-top text-xs text-[#334155] whitespace-nowrap">
                {item.owner || (
                  <span className="text-[#94A3B8]">Unavailable</span>
                )}
              </td>
              <td className="py-3.5 px-4 align-top text-xs font-mono text-[#334155] whitespace-nowrap">
                {item.deadline || (
                  <span className="text-[#94A3B8] font-sans">Not specified</span>
                )}
              </td>
              <td className="py-3.5 px-4 align-top text-xs text-[#64748B] whitespace-nowrap">
                {item.speaker || 'Unavailable'} ·{' '}
                <span className="font-mono">
                  {item.timestamp || 'Unavailable'}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
