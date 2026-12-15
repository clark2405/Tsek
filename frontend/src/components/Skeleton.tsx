export function ExamListSkeleton() {
  return (
    <div aria-label="Loading exams" role="status">
      <div className="skel" style={{ width: 190, height: 12 }} />
      <div className="skel" style={{ width: 210, height: 34, margin: '14px 0 24px' }} />
      <div className="bento">
        <div className="stat">
          <div className="skel" style={{ width: 60, height: 34 }} />
        </div>
        <div className="stat dark">
          <div className="skel" style={{ width: 92, height: 30, opacity: 0.2 }} />
        </div>
      </div>
      <div className="list" style={{ marginTop: 40 }}>
        {[0, 1, 2].map((i) => (
          <div className="row" key={i}>
            <div className="skel" style={{ width: 40, height: 40, borderRadius: '50%' }} />
            <div className="body">
              <div className="skel" style={{ width: '60%', height: 14 }} />
              <div className="skel" style={{ width: '40%', height: 11 }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
