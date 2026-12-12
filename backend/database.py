import os
from datetime import datetime, timezone
from typing import Generator

from sqlalchemy import (
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
    create_engine,
)
from sqlalchemy.orm import DeclarativeBase, Session, relationship, sessionmaker

# Production: set DATABASE_URL=postgresql+psycopg2://user:pass@host:5432/homedesigner
# Local default: SQLite relational database file (zero-config local persistence)
DEFAULT_SQLITE_PATH = os.path.join(os.path.dirname(__file__), "homedesigner.db")
_raw_db_url = os.environ.get("DATABASE_URL", f"sqlite:///{DEFAULT_SQLITE_PATH}").strip()
if _raw_db_url.startswith("postgres://"):
    _raw_db_url = _raw_db_url.replace("postgres://", "postgresql+psycopg2://", 1)
elif _raw_db_url.startswith("postgresql://") and "+psycopg2" not in _raw_db_url:
    _raw_db_url = _raw_db_url.replace("postgresql://", "postgresql+psycopg2://", 1)

DATABASE_URL = _raw_db_url

connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(
    DATABASE_URL,
    connect_args=connect_args,
    pool_pre_ping=True,
    future=True,
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)


class Base(DeclarativeBase):
    pass


class UserModel(Base):
    __tablename__ = "users"

    id = Column(String(64), primary_key=True, index=True)
    email = Column(String(255), unique=True, index=True, nullable=False)
    name = Column(String(120), nullable=False)
    password_hash = Column(String(255), nullable=False)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)

    projects = relationship("ProjectVersionModel", back_populates="owner", cascade="all, delete-orphan")
    inquiries = relationship("DesignerInquiryModel", back_populates="user")


class ProjectVersionModel(Base):
    __tablename__ = "projects"

    id = Column(String(64), primary_key=True, index=True)
    user_id = Column(String(64), ForeignKey("users.id"), nullable=True, index=True)
    title = Column(String(255), nullable=False)
    version_name = Column(String(255), nullable=False)
    design_style = Column(String(64), default="default", nullable=False)
    ceiling_height_cm = Column(Float, default=280.0, nullable=False)
    pricing_tier = Column(String(32), default="standard", nullable=False)
    scene_data = Column(JSON, nullable=False)
    updated_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)

    owner = relationship("UserModel", back_populates="projects")


class CustomGlbAssetModel(Base):
    __tablename__ = "custom_glb_models"

    id = Column(String(64), primary_key=True, index=True)
    user_id = Column(String(64), ForeignKey("users.id"), nullable=True, index=True)
    name = Column(String(255), nullable=False)
    category = Column(String(64), default="living_room", nullable=False)
    file_url = Column(Text, nullable=False)
    width_cm = Column(Float, default=120.0, nullable=False)
    depth_cm = Column(Float, default=60.0, nullable=False)
    height_cm = Column(Float, default=80.0, nullable=False)
    default_price = Column(Integer, default=15000, nullable=False)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)


class DesignerInquiryModel(Base):
    __tablename__ = "designer_inquiries"

    id = Column(String(64), primary_key=True, index=True)
    user_id = Column(String(64), ForeignKey("users.id"), nullable=True, index=True)
    designer_id = Column(String(64), nullable=False)
    designer_name = Column(String(120), nullable=False)
    project_title = Column(String(255), nullable=False)
    design_style = Column(String(64), default="default", nullable=False)
    floor_ping = Column(Float, default=0.0, nullable=False)
    estimated_budget = Column(Integer, default=0, nullable=False)
    contact_name = Column(String(120), nullable=False)
    contact_phone_or_email = Column(String(255), nullable=False)
    notes = Column(Text, default="", nullable=False)
    status = Column(String(32), default="submitted", nullable=False)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=False)

    user = relationship("UserModel", back_populates="inquiries")


def init_db() -> None:
    Base.metadata.create_all(bind=engine)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
