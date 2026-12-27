export function DayOrganizationInfo({
  count,
  organize,
}: {
  count: number;
  organize?: () => void;
}) {
  if (count <= 0) return null;
  return (
    <details className="day-organization-info">
      <summary>整理信息</summary>
      <p>整理后新增 {count} 条内容，可按需整理。</p>
      {organize && (
        <button className="text-button" onClick={organize}>
          选择整理内容
        </button>
      )}
    </details>
  );
}
