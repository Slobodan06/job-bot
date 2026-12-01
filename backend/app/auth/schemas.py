from datetime import datetime
from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    name: str = Field(min_length=1, max_length=120)

    @field_validator("name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        return v.strip()


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class ResendVerificationRequest(BaseModel):
    email: EmailStr


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class ProfileUpdateRequest(BaseModel):
    name: str | None = Field(default=None, max_length=120)
    headline: str | None = Field(default=None, max_length=200)
    target_role: str | None = Field(default=None, max_length=120)
    location: str | None = Field(default=None, max_length=120)
    bio: str | None = Field(default=None, max_length=2000)


class MemberAccessUpdate(BaseModel):
    has_access: bool


class MemberPermissionsUpdate(BaseModel):
    can_manage_applications: bool


class MemberTypeUpdate(BaseModel):
    member_type: Literal["team_member", "bidder"]


class MemberFeaturesUpdate(BaseModel):
    """Only the features sent are changed."""

    application_questions: bool | None = None
    autofill: bool | None = None


class MemberAssignmentUpdate(BaseModel):
    team_member_id: str | None = None


class MemberDeleteResponse(BaseModel):
    email: str
    applications_deleted: int = 0
    files_deleted: int = 0


class MemberPasswordReset(BaseModel):
    new_password: str = Field(min_length=8, max_length=128)
    # Ends every signed-in session of the member so the old password can't keep working.
    sign_out_everywhere: bool = True


class MemberTemplateUpdate(BaseModel):
    template_key: str | None = Field(default=None, max_length=64)


class UserPublic(BaseModel):
    id: str
    email: str
    name: str = ""
    avatar_url: str = ""
    headline: str = ""
    target_role: str = ""
    location: str = ""
    bio: str = ""
    role: Literal["owner", "member"] = "member"
    email_verified: bool = False
    has_access: bool = False
    can_manage_applications: bool = False
    member_type: Literal["team_member", "bidder"] = "team_member"
    can_view_team_applications: bool = False
    # Owner-controlled: may this member use the "Application questions" tab?
    can_use_application_questions: bool = False
    # Owner-controlled: may this member use the extension's Auto-fill button?
    can_use_autofill: bool = False
    # Team members: whether they've saved the base resume their bidders work from.
    has_base_resume: bool = False
    # Bidders: the team member whose profile they work under.
    assigned_team_member_id: str | None = None
    cv_template_key: str = ""
    cv_template_label: str = ""
    created_at: datetime | None = None
    updated_at: datetime | None = None


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserPublic


class AuthResultResponse(BaseModel):
    status: Literal["pending_verification", "pending_access", "authenticated"]
    message: str
    email: str
    access_token: str | None = None
    user: UserPublic | None = None


class MessageResponse(BaseModel):
    message: str
