"""Team Collaboration Engine - Approval workflow, comments, version control, roles."""

import json
import os
from datetime import datetime
from typing import Any
from dataclasses import dataclass, asdict, field
from enum import Enum


class Role(Enum):
    CREATOR = "creator"           # Makes content
    EDITOR = "editor"             # Edits video
    MANAGER = "manager"           # Approves/publishes
    ADMIN = "admin"               # Full access


class ProjectStatus(Enum):
    DRAFT = "draft"
    IN_REVIEW = "in_review"
    APPROVED = "approved"
    REJECTED = "rejected"
    PUBLISHED = "published"
    ARCHIVED = "archived"


class CommentType(Enum):
    GENERAL = "general"
    TIMESTAMP = "timestamp"       # Linked to specific time in video
    SLOT = "slot"                 # Linked to specific slot in timeline
    APPROVAL = "approval"         # Approval/rejection comment


@dataclass
class TeamMember:
    user_id: str
    name: str
    email: str
    role: Role
    avatar_url: str = ""
    created_at: str = field(default_factory=lambda: datetime.now().isoformat())


@dataclass
class Comment:
    comment_id: str
    project_id: str
    user_id: str
    user_name: str
    content: str
    comment_type: CommentType = CommentType.GENERAL
    timestamp_seconds: float | None = None  # For timestamp comments
    slot_index: int | None = None         # For slot-specific comments
    parent_comment_id: str | None = None  # For replies
    created_at: str = field(default_factory=lambda: datetime.now().isoformat())
    resolved: bool = False


@dataclass
class ProjectVersion:
    version_id: str
    project_id: str
    version_number: int
    rencana_snapshot: dict[str, Any]
    created_by: str
    created_at: str = field(default_factory=lambda: datetime.now().isoformat())
    changelog: str = ""


@dataclass
class ApprovalRecord:
    approval_id: str
    project_id: str
    version_id: str
    reviewer_id: str
    reviewer_name: str
    status: str  # "approved" or "rejected"
    comments: str
    created_at: str = field(default_factory=lambda: datetime.now().isoformat())


@dataclass
class CollaborativeProject:
    project_id: str
    name: str
    description: str = ""
    status: ProjectStatus = ProjectStatus.DRAFT
    owner_id: str = ""
    members: list[str] = field(default_factory=list)  # user_ids
    current_version: int = 1
    created_at: str = field(default_factory=lambda: datetime.now().isoformat())
    updated_at: str = field(default_factory=lambda: datetime.now().isoformat())
    approved_version: int | None = None
    published_at: str | None = None
    tags: list[str] = field(default_factory=list)


class TeamCollaborationManager:
    """Manage team collaboration on video projects."""

    def __init__(self, storage_path: str):
        self.storage_path = storage_path
        self.projects_file = os.path.join(storage_path, "projects.json")
        self.members_file = os.path.join(storage_path, "members.json")
        self.comments_file = os.path.join(storage_path, "comments.json")
        self.versions_file = os.path.join(storage_path, "versions.json")
        self.approvals_file = os.path.join(storage_path, "approvals.json")
        os.makedirs(storage_path, exist_ok=True)
        self._load_all()

    def _load_all(self):
        self.projects: dict[str, CollaborativeProject] = {}
        self.members: dict[str, TeamMember] = {}
        self.comments: dict[str, list[Comment]] = {}  # project_id -> comments
        self.versions: dict[str, list[ProjectVersion]] = {}  # project_id -> versions
        self.approvals: dict[str, list[ApprovalRecord]] = {}  # project_id -> approvals

        # Load projects
        if os.path.exists(self.projects_file):
            try:
                with open(self.projects_file, 'r', encoding='utf-8') as f:
                    data = json.load(f)
                    for k, v in data.items():
                        v['status'] = ProjectStatus(v['status'])
                        self.projects[k] = CollaborativeProject(**v)
            except:
                pass

        # Load members
        if os.path.exists(self.members_file):
            try:
                with open(self.members_file, 'r', encoding='utf-8') as f:
                    data = json.load(f)
                    for k, v in data.items():
                        v['role'] = Role(v['role'])
                        self.members[k] = TeamMember(**v)
            except:
                pass

        # Load comments
        if os.path.exists(self.comments_file):
            try:
                with open(self.comments_file, 'r', encoding='utf-8') as f:
                    data = json.load(f)
                    for proj_id, comments_list in data.items():
                        self.comments[proj_id] = [Comment(**c) for c in comments_list]
            except:
                pass

        # Load versions
        if os.path.exists(self.versions_file):
            try:
                with open(self.versions_file, 'r', encoding='utf-8') as f:
                    data = json.load(f)
                    for proj_id, versions_list in data.items():
                        self.versions[proj_id] = [ProjectVersion(**v) for v in versions_list]
            except:
                pass

        # Load approvals
        if os.path.exists(self.approvals_file):
            try:
                with open(self.approvals_file, 'r', encoding='utf-8') as f:
                    data = json.load(f)
                    for proj_id, approvals_list in data.items():
                        self.approvals[proj_id] = [ApprovalRecord(**a) for a in approvals_list]
            except:
                pass

    def _save_projects(self):
        data = {k: asdict(v) for k, v in self.projects.items()}
        for v in data.values():
            v['status'] = v['status'].value if hasattr(v['status'], 'value') else v['status']
        with open(self.projects_file, 'w', encoding='utf-8') as f:
            json.dump(data, f, indent=2, ensure_ascii=False)

    def _save_members(self):
        data = {k: asdict(v) for k, v in self.members.items()}
        for v in data.values():
            v['role'] = v['role'].value if hasattr(v['role'], 'value') else v['role']
        with open(self.members_file, 'w', encoding='utf-8') as f:
            json.dump(data, f, indent=2, ensure_ascii=False)

    def _save_comments(self):
        data = {k: [asdict(c) for c in v] for k, v in self.comments.items()}
        with open(self.comments_file, 'w', encoding='utf-8') as f:
            json.dump(data, f, indent=2, ensure_ascii=False)

    def _save_versions(self):
        data = {k: [asdict(v) for v in v_list] for k, v_list in self.versions.items()}
        with open(self.versions_file, 'w', encoding='utf-8') as f:
            json.dump(data, f, indent=2, ensure_ascii=False)

    def _save_approvals(self):
        data = {k: [asdict(a) for a in v] for k, v in self.approvals.items()}
        with open(self.approvals_file, 'w', encoding='utf-8') as f:
            json.dump(data, f, indent=2, ensure_ascii=False)

    # ==================== Member Management ====================

    def add_member(self, member: TeamMember) -> bool:
        if member.user_id in self.members:
            return False
        self.members[member.user_id] = member
        self._save_members()
        return True

    def get_member(self, user_id: str) -> TeamMember | None:
        return self.members.get(user_id)

    def list_members(self, role: Role | None = None) -> list[TeamMember]:
        members = list(self.members.values())
        if role:
            members = [m for m in members if m.role == role]
        return members

    def update_member_role(self, user_id: str, new_role: Role) -> bool:
        if user_id not in self.members:
            return False
        self.members[user_id].role = new_role
        self._save_members()
        return True

    # ==================== Project Management ====================

    def create_project(
        self,
        project_id: str,
        name: str,
        owner_id: str,
        description: str = "",
    ) -> CollaborativeProject:
        project = CollaborativeProject(
            project_id=project_id,
            name=name,
            description=description,
            owner_id=owner_id,
            members=[owner_id],
            status=ProjectStatus.DRAFT,
        )
        self.projects[project_id] = project
        self.comments[project_id] = []
        self.versions[project_id] = []
        self.approvals[project_id] = []
        self._save_projects()
        return project

    def get_project(self, project_id: str) -> CollaborativeProject | None:
        return self.projects.get(project_id)

    def list_projects(
        self,
        status: ProjectStatus | None = None,
        member_id: str | None = None,
    ) -> list[CollaborativeProject]:
        projects = list(self.projects.values())

        if status:
            projects = [p for p in projects if p.status == status]

        if member_id:
            projects = [p for p in projects if member_id in p.members]

        return sorted(projects, key=lambda p: p.updated_at, reverse=True)

    def update_project(self, project_id: str, **kwargs) -> bool:
        if project_id not in self.projects:
            return False

        project = self.projects[project_id]
        for key, value in kwargs.items():
            if hasattr(project, key):
                if key == 'status' and isinstance(value, str):
                    value = ProjectStatus(value)
                setattr(project, key, value)

        project.updated_at = datetime.now().isoformat()
        self._save_projects()
        return True

    def add_member_to_project(self, project_id: str, user_id: str) -> bool:
        if project_id not in self.projects or user_id not in self.members:
            return False
        project = self.projects[project_id]
        if user_id not in project.members:
            project.members.append(user_id)
            project.updated_at = datetime.now().isoformat()
            self._save_projects()
        return True

    def remove_member_from_project(self, project_id: str, user_id: str) -> bool:
        if project_id not in self.projects:
            return False
        project = self.projects[project_id]
        if user_id in project.members and user_id != project.owner_id:
            project.members.remove(user_id)
            project.updated_at = datetime.now().isoformat()
            self._save_projects()
            return True
        return False

    # ==================== Version Control ====================

    def create_version(
        self,
        project_id: str,
        rencana_snapshot: dict[str, Any],
        created_by: str,
        changelog: str = "",
    ) -> ProjectVersion | None:
        if project_id not in self.projects:
            return None

        project = self.projects[project_id]
        version_number = project.current_version + 1

        version = ProjectVersion(
            version_id=f"{project_id}_v{version_number}",
            project_id=project_id,
            version_number=version_number,
            rencana_snapshot=rencana_snapshot,
            created_by=created_by,
            changelog=changelog or f"Version {version_number} by {created_by}",
        )

        if project_id not in self.versions:
            self.versions[project_id] = []
        self.versions[project_id].append(version)

        project.current_version = version_number
        project.updated_at = datetime.now().isoformat()

        self._save_versions()
        self._save_projects()

        return version

    def get_versions(self, project_id: str) -> list[ProjectVersion]:
        return self.versions.get(project_id, [])

    def get_version(self, project_id: str, version_number: int) -> ProjectVersion | None:
        for v in self.versions.get(project_id, []):
            if v.version_number == version_number:
                return v
        return None

    def restore_version(self, project_id: str, version_number: int, restored_by: str) -> ProjectVersion | None:
        """Restore a previous version as new current version."""
        version = self.get_version(project_id, version_number)
        if not version:
            return None

        return self.create_version(
            project_id=project_id,
            rencana_snapshot=version.rencana_snapshot,
            created_by=restored_by,
            changelog=f"Restored from v{version_number} by {restored_by}",
        )

    # ==================== Comments & Review ====================

    def add_comment(
        self,
        project_id: str,
        user_id: str,
        content: str,
        comment_type: CommentType = CommentType.GENERAL,
        timestamp_seconds: float | None = None,
        slot_index: int | None = None,
        parent_comment_id: str | None = None,
    ) -> Comment | None:
        if project_id not in self.projects or user_id not in self.members:
            return None

        user = self.members[user_id]

        comment = Comment(
            comment_id=f"{project_id}_c{len(self.comments.get(project_id, [])) + 1}_{datetime.now().timestamp()}",
            project_id=project_id,
            user_id=user_id,
            user_name=user.name,
            content=content,
            comment_type=comment_type,
            timestamp_seconds=timestamp_seconds,
            slot_index=slot_index,
            parent_comment_id=parent_comment_id,
        )

        if project_id not in self.comments:
            self.comments[project_id] = []
        self.comments[project_id].append(comment)
        self._save_comments()

        return comment

    def get_comments(
        self,
        project_id: str,
        comment_type: CommentType | None = None,
        slot_index: int | None = None,
    ) -> list[Comment]:
        comments = self.comments.get(project_id, [])

        if comment_type:
            comments = [c for c in comments if c.comment_type == comment_type]

        if slot_index is not None:
            comments = [c for c in comments if c.slot_index == slot_index]

        return sorted(comments, key=lambda c: c.created_at)

    def resolve_comment(self, project_id: str, comment_id: str) -> bool:
        for comment in self.comments.get(project_id, []):
            if comment.comment_id == comment_id:
                comment.resolved = True
                self._save_comments()
                return True
        return False

    # ==================== Approval Workflow ====================

    def request_approval(
        self,
        project_id: str,
        version_id: str,
        reviewer_id: str,
    ) -> ApprovalRecord | None:
        """Request approval from a reviewer (manager/admin)."""
        if project_id not in self.projects or reviewer_id not in self.members:
            return None

        project = self.projects[project_id]
        reviewer = self.members[reviewer_id]

        if reviewer.role not in [Role.MANAGER, Role.ADMIN]:
            return None

        # Update project status
        project.status = ProjectStatus.IN_REVIEW
        project.updated_at = datetime.now().isoformat()
        self._save_projects()

        return None  # Approval is created when reviewer acts

    def submit_approval(
        self,
        project_id: str,
        version_id: str,
        reviewer_id: str,
        status: str,  # "approved" or "rejected"
        comments: str = "",
    ) -> ApprovalRecord | None:
        if project_id not in self.projects or reviewer_id not in self.members:
            return None

        project = self.projects[project_id]
        reviewer = self.members[reviewer_id]

        if reviewer.role not in [Role.MANAGER, Role.ADMIN]:
            return None

        approval = ApprovalRecord(
            approval_id=f"{project_id}_appr_{datetime.now().timestamp()}",
            project_id=project_id,
            version_id=version_id,
            reviewer_id=reviewer_id,
            reviewer_name=reviewer.name,
            status=status,
            comments=comments,
        )

        if project_id not in self.approvals:
            self.approvals[project_id] = []
        self.approvals[project_id].append(approval)

        # Update project status
        if status == "approved":
            project.status = ProjectStatus.APPROVED
            project.approved_version = int(version_id.split('_v')[-1])
        else:
            project.status = ProjectStatus.REJECTED

        project.updated_at = datetime.now().isoformat()

        self._save_approvals()
        self._save_projects()

        return approval

    def get_approvals(self, project_id: str) -> list[ApprovalRecord]:
        return self.approvals.get(project_id, [])

    def can_user_approve(self, project_id: str, user_id: str) -> bool:
        if user_id not in self.members:
            return False
        member = self.members[user_id]
        return member.role in [Role.MANAGER, Role.ADMIN]

    # ==================== Publishing ====================

    def publish_project(self, project_id: str, published_by: str) -> bool:
        if project_id not in self.projects:
            return False

        project = self.projects[project_id]

        # Check if user has permission
        if published_by not in self.members:
            return False
        member = self.members[published_by]
        if member.role not in [Role.MANAGER, Role.ADMIN, Role.EDITOR]:
            return False

        # Check if approved
        if project.status != ProjectStatus.APPROVED:
            return False

        project.status = ProjectStatus.PUBLISHED
        project.published_at = datetime.now().isoformat()
        project.updated_at = datetime.now().isoformat()
        self._save_projects()

        return True

    # ==================== Activity Feed ====================

    def get_activity_feed(self, project_id: str, limit: int = 50) -> list[dict[str, Any]]:
        """Get combined activity feed (comments, versions, approvals)."""
        activities = []

        # Comments
        for c in self.get_comments(project_id):
            activities.append({
                "type": "comment",
                "timestamp": c.created_at,
                "user": c.user_name,
                "content": c.content[:100],
                "comment_id": c.comment_id,
            })

        # Versions
        for v in self.get_versions(project_id):
            activities.append({
                "type": "version",
                "timestamp": v.created_at,
                "user": v.created_by,
                "content": f"Created version {v.version_number}: {v.changelog[:100]}",
                "version_id": v.version_id,
            })

        # Approvals
        for a in self.get_approvals(project_id):
            activities.append({
                "type": "approval",
                "timestamp": a.created_at,
                "user": a.reviewer_name,
                "content": f"{status.capitalize()}: {a.comments[:100]}",
                "approval_id": a.approval_id,
            })

        # Sort by timestamp descending
        activities.sort(key=lambda x: x["timestamp"], reverse=True)

        return activities[:limit]

    def get_project_stats(self, project_id: str) -> dict[str, Any]:
        """Get project statistics."""
        project = self.get_project(project_id)
        if not project:
            return {}

        return {
            "project_id": project_id,
            "name": project.name,
            "status": project.status.value,
            "current_version": project.current_version,
            "total_versions": len(self.get_versions(project_id)),
            "total_comments": len(self.get_comments(project_id)),
            "unresolved_comments": len([c for c in self.get_comments(project_id) if not c.resolved]),
            "approvals_count": len(self.get_approvals(project_id)),
            "members_count": len(project.members),
            "created_at": project.created_at,
            "updated_at": project.updated_at,
            "published_at": project.published_at,
        }


if __name__ == "__main__":
    print("=" * 60)
    print("TEAM COLLABORATION MANAGER - TEST")
    print("=" * 60)

    manager = TeamCollaborationManager("/tmp/team_test")

    # Add members
    creator = TeamMember("u1", "Alice Creator", "alice@example.com", Role.CREATOR)
    editor = TeamMember("u2", "Bob Editor", "bob@example.com", Role.EDITOR)
    manager_member = TeamMember("u3", "Carol Manager", "carol@example.com", Role.MANAGER)

    manager.add_member(creator)
    manager.add_member(editor)
    manager.add_member(manager_member)

    # Create project
    project = manager.create_project("proj_001", "Fashion Affiliate Video", "u1", "Q4 Campaign")
    print(f"Created project: {project.name} ({project.project_id})")

    # Add team members
    manager.add_member_to_project("proj_001", "u2")
    manager.add_member_to_project("proj_001", "u3")

    # Create version
    mock_rencana = {"slot": [], "enhancement": {}}
    v1 = manager.create_version("proj_001", mock_rencana, "u2", "Initial draft")
    print(f"Created version: {v1.version_number}")

    # Add comments
    manager.add_comment("proj_001", "u3", "Hook terlalu panjang, pendekin ke 2.5 detik", CommentType.GENERAL)
    manager.add_comment("proj_001", "u2", "Ok, akan revisi", CommentType.GENERAL, parent_comment_id="test")

    # Approval workflow
    approval = manager.submit_approval("proj_001", v1.version_id, "u3", "rejected", "Hook perlu dipendekkan")
    print(f"Approval: {approval.status} by {approval.reviewer_name}")

    # Revise and re-submit
    v2 = manager.create_version("proj_001", mock_rencana, "u2", "Shortened hook to 2.5s")
    approval2 = manager.submit_approval("proj_001", v2.version_id, "u3", "approved", "Hook oke sekarang")
    print(f"Approval: {approval2.status}")

    # Publish
    manager.publish_project("proj_001", "u3")

    # Check stats
    stats = manager.get_project_stats("proj_001")
    print(f"\nProject Stats: {stats}")

    # Activity feed
    feed = manager.get_activity_feed("proj_001")
    print(f"\nActivity Feed ({len(feed)} items):")
    for a in feed[:5]:
        print(f"  [{a['type']}] {a['user']}: {a['content'][:60]}")
