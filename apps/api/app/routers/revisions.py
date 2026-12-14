from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import RevisionChange

router = APIRouter(prefix="/api/projects", tags=["revisions"])


@router.get("/{project_id}/revisions")
def list_revisions(project_id: int, db: Session = Depends(get_db)):
    changes = db.scalars(select(RevisionChange).where(RevisionChange.project_id == project_id)).all()
    return {
        "project_id": project_id,
        "from_revision": "A",
        "to_revision": "B",
        "change_count": len(changes),
        "changes": [
            {"change_type": c.change_type, "tag": c.tag, "field": c.field,
             "old_value": c.old_value, "new_value": c.new_value, "affected_3d": c.affected_3d}
            for c in changes
        ],
    }


@router.get("/{project_id}/revisions/compare")
def compare_revisions(project_id: int, from_rev: str = Query("A"), to_rev: str = Query("B"),
                      db: Session = Depends(get_db)):
    changes = db.scalars(select(RevisionChange).where(
        RevisionChange.project_id == project_id,
        RevisionChange.from_revision == from_rev,
        RevisionChange.to_revision == to_rev)).all()
    by_type: dict[str, int] = {}
    for c in changes:
        by_type[c.change_type] = by_type.get(c.change_type, 0) + 1
    return {
        "from_revision": from_rev, "to_revision": to_rev,
        "summary": by_type,
        "changes": [
            {"change_type": c.change_type, "tag": c.tag, "field": c.field,
             "old_value": c.old_value, "new_value": c.new_value, "affected_3d": c.affected_3d}
            for c in changes
        ],
    }
