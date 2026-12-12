import os
import re
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from sqlalchemy.orm import Session

from backend.auth import (
    create_access_token,
    get_optional_current_user,
    hash_password,
    require_current_user,
    verify_password,
)
from backend.database import (
    DATABASE_URL,
    CustomGlbAssetModel,
    DesignerInquiryModel,
    ProjectVersionModel,
    UserModel,
    get_db,
    init_db,
)
from backend.floorplan_ai import analyze_with_gemini, analyze_with_opencv

MODELS_UPLOAD_DIR = os.path.join(os.path.dirname(__file__), "uploads", "models")
os.makedirs(MODELS_UPLOAD_DIR, exist_ok=True)

init_db()

app = FastAPI(
    title="HomeDesigner 3D Backend API (Phase 5)",
    description="Dual-Engine AI Floorplan Vectorizer + SQLAlchemy DB Persistence + JWT Auth + GLB Model Library + Designer Matching",
    version="5.0.0",
)

_raw_origins = os.environ.get("ALLOWED_ORIGINS", "*").strip()
_allowed_origins = (
    ["*"]
    if _raw_origins == "*"
    else [o.strip().rstrip("/") for o in _raw_origins.split(",") if o.strip()]
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins,
    allow_credentials=_allowed_origins != ["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/static/models", StaticFiles(directory=MODELS_UPLOAD_DIR), name="custom_models")


# --- Pydantic Schemas ---

class RegisterRequest(BaseModel):
    email: str
    name: str
    password: str


class LoginRequest(BaseModel):
    email: str
    password: str


class ProjectSaveRequest(BaseModel):
    id: Optional[str] = None
    title: str
    version_name: Optional[str] = None
    design_style: str = "default"
    ceiling_height_cm: float = 280.0
    pricing_tier: str = "standard"
    scene_data: Dict[str, Any]


class DesignerInquiryRequest(BaseModel):
    designer_id: str
    designer_name: str
    project_title: str
    design_style: str = "default"
    floor_ping: float = 0.0
    estimated_budget: int = 0
    contact_name: str
    contact_phone_or_email: str
    notes: str = ""


# --- Curated Partner Designers / Contractors Directory ---

PARTNER_DESIGNERS: List[Dict[str, Any]] = [
    {
        "id": "des_nordic_studio",
        "name": "森日空間設計事務所",
        "role": "室內設計團隊",
        "location": "台北 / 新北 / 桃園",
        "rating": 4.9,
        "completedProjects": 86,
        "styles": ["nordic", "japanese", "korean"],
        "pricePerPingRange": "NT$ 4.5萬 ~ 7.5萬 / 坪",
        "highlights": ["擅長小宅動線放大", "無毒系統櫃整合", "透明分階段報價"],
        "avatarColor": "#059669",
    },
    {
        "id": "des_mediterranean_craft",
        "name": "蔚藍白日夢空間製作",
        "role": "風格軟硬裝設計師",
        "location": "台中 / 彰化 / 台南",
        "rating": 4.8,
        "completedProjects": 52,
        "styles": ["greek", "korean", "nordic"],
        "pricePerPingRange": "NT$ 4萬 ~ 6.8萬 / 坪",
        "highlights": ["海島灰泥與拱門造型", "奶油風全室色彩規劃", "高 CP 值軟裝代採購"],
        "avatarColor": "#0284c7",
    },
    {
        "id": "des_oriental_zen",
        "name": "墨韻築居室內設計",
        "role": "資深建築室內設計師",
        "location": "台北 / 新竹 / 台中",
        "rating": 4.9,
        "completedProjects": 114,
        "styles": ["chinese", "japanese", "taiwanese"],
        "pricePerPingRange": "NT$ 6萬 ~ 10萬 / 坪",
        "highlights": ["新中式實木格柵工藝", "日式和室榻榻米訂製", "老屋翻新結構評估"],
        "avatarColor": "#b45309",
    },
    {
        "id": "des_taiwan_master",
        "name": "寶島誠信統包工班聯盟",
        "role": "直營統包工班（免設計費）",
        "location": "全台主要都會區",
        "rating": 4.7,
        "completedProjects": 230,
        "styles": ["taiwanese", "nordic", "japanese", "chinese", "korean", "greek"],
        "pricePerPingRange": "NT$ 2.8萬 ~ 5萬 / 坪",
        "highlights": ["磨石子與清水模施作", "水電/油漆/木地板一條龍", "適合小資首購與輕裝修"],
        "avatarColor": "#0f766e",
    },
]


# --- Health Check ---

@app.get("/health")
def health_check():
    db_backend = "postgresql" if DATABASE_URL.startswith("postgresql") else "sqlite"
    return {
        "status": "ok",
        "version": "5.0.0",
        "service": "HomeDesigner 3D FastAPI (Phase 5)",
        "database_backend": db_backend,
        "gemini_env_configured": bool(os.environ.get("GEMINI_API_KEY")),
        "engines": ["gemini-vision-auto-discovery", "local-opencv"],
    }


# --- Phase 5.1: Authentication Endpoints ---

@app.post("/api/v1/auth/register")
def register_user(req: RegisterRequest, db: Session = Depends(get_db)):
    email = req.email.strip().lower()
    name = req.name.strip() or email.split("@")[0]
    if not email or "@" not in email:
        raise HTTPException(status_code=400, detail="請輸入有效的 Email 格式")
    if len(req.password) < 4:
        raise HTTPException(status_code=400, detail="密碼長度至少需要 4 個字元")

    existing = db.query(UserModel).filter(UserModel.email == email).first()
    if existing:
        raise HTTPException(status_code=409, detail="此 Email 已經註冊過，請直接登入")

    user = UserModel(
        id=f"usr_{uuid.uuid4().hex[:12]}",
        email=email,
        name=name,
        password_hash=hash_password(req.password),
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token(user.id, user.email, user.name)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {"id": user.id, "email": user.email, "name": user.name},
    }


@app.post("/api/v1/auth/login")
def login_user(req: LoginRequest, db: Session = Depends(get_db)):
    email = req.email.strip().lower()
    user = db.query(UserModel).filter(UserModel.email == email).first()
    if not user or not verify_password(req.password, user.password_hash):
        raise HTTPException(status_code=401, detail="帳號或密碼不正確")

    token = create_access_token(user.id, user.email, user.name)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {"id": user.id, "email": user.email, "name": user.name},
    }


@app.get("/api/v1/auth/me")
def get_me(user: UserModel = Depends(require_current_user)):
    return {
        "id": user.id,
        "email": user.email,
        "name": user.name,
        "created_at": user.created_at.isoformat() if user.created_at else None,
    }


# --- Phase 4: Dual-Engine AI Floorplan Analysis ---

@app.post("/api/v1/floorplan/analyze")
async def analyze_floorplan(
    file: UploadFile = File(...),
    scale_px_per_cm: float = Form(1.0),
    gemini_api_key: Optional[str] = Form(None),
    preferred_engine: str = Form("auto"),
):
    image_bytes = await file.read()
    if not image_bytes:
        raise HTTPException(status_code=400, detail="請上傳有效的平面圖圖片檔")

    effective_key = (gemini_api_key or "").strip() or os.environ.get("GEMINI_API_KEY", "").strip()
    fallback_reason: Optional[str] = None
    result: Optional[Dict[str, Any]] = None

    if preferred_engine != "opencv" and effective_key:
        try:
            result = analyze_with_gemini(
                image_bytes=image_bytes,
                mime_type=file.content_type or "image/png",
                api_key=effective_key,
                scale_px_per_cm=scale_px_per_cm,
            )
            if not result["scene_data"]["walls"]:
                raise ValueError("Gemini 未偵測到有效牆段，切換為 OpenCV 辨識")
        except Exception as exc:
            fallback_reason = f"Gemini Vision 呼叫失敗（{str(exc)[:120]}），已自動降級為本機 OpenCV 牆線辨識"
            result = None
    elif preferred_engine == "gemini" and not effective_key:
        fallback_reason = "尚未設定 Gemini API Key，已自動使用本機 OpenCV 牆線辨識"

    if result is None:
        try:
            result = analyze_with_opencv(
                image_bytes=image_bytes,
                scale_px_per_cm=scale_px_per_cm,
            )
        except Exception as exc:
            raise HTTPException(status_code=422, detail=f"影像解析失敗：{str(exc)}")

    scene = result["scene_data"]
    openings_count = sum(len(w.get("openings", [])) for w in scene.get("walls", []))

    return {
        "status": "success",
        "engine": result["engine"],
        "confidence": result["confidence"],
        "fallback_reason": fallback_reason,
        "image_size": result.get("image_size"),
        "stats": {
            "corners": len(scene.get("corners", [])),
            "walls": len(scene.get("walls", [])),
            "rooms": len(scene.get("rooms", [])),
            "openings": openings_count,
        },
        "scene_data": scene,
    }


# --- Phase 5.2: Database-Backed Project Version Persistence ---

@app.get("/api/v1/projects")
def list_projects(
    user: Optional[UserModel] = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    if not user:
        return {"projects": []}
    rows = (
        db.query(ProjectVersionModel)
        .filter(ProjectVersionModel.user_id == user.id)
        .order_by(ProjectVersionModel.updated_at.desc())
        .all()
    )
    return {
        "projects": [
            {
                "id": r.id,
                "title": r.title,
                "version_name": r.version_name,
                "design_style": r.design_style,
                "ceiling_height_cm": r.ceiling_height_cm,
                "pricing_tier": r.pricing_tier,
                "scene_data": r.scene_data,
                "updated_at": r.updated_at.isoformat() if r.updated_at else None,
            }
            for r in rows
        ]
    }


@app.post("/api/v1/projects")
def create_or_save_project(
    req: ProjectSaveRequest,
    user: Optional[UserModel] = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    proj_id = req.id or (req.scene_data.get("id") if isinstance(req.scene_data, dict) else None) or f"proj_{uuid.uuid4().hex[:10]}"
    existing = db.query(ProjectVersionModel).filter(ProjectVersionModel.id == proj_id).first()

    version_name = req.version_name or (
        req.scene_data.get("versionName") if isinstance(req.scene_data, dict) else None
    ) or req.title

    if existing:
        if existing.user_id and user and existing.user_id != user.id:
            raise HTTPException(status_code=403, detail="無權限修改他人專案")
        existing.title = req.title
        existing.version_name = version_name
        existing.design_style = req.design_style
        existing.ceiling_height_cm = req.ceiling_height_cm
        existing.pricing_tier = req.pricing_tier
        existing.scene_data = req.scene_data
        existing.updated_at = datetime.now(timezone.utc)
        if user and not existing.user_id:
            existing.user_id = user.id
        db.commit()
        db.refresh(existing)
        saved = existing
    else:
        saved = ProjectVersionModel(
            id=proj_id,
            user_id=user.id if user else None,
            title=req.title,
            version_name=version_name,
            design_style=req.design_style,
            ceiling_height_cm=req.ceiling_height_cm,
            pricing_tier=req.pricing_tier,
            scene_data=req.scene_data,
        )
        db.add(saved)
        db.commit()
        db.refresh(saved)

    return {
        "id": saved.id,
        "user_id": saved.user_id,
        "title": saved.title,
        "version_name": saved.version_name,
        "updated_at": saved.updated_at.isoformat() if saved.updated_at else None,
    }


@app.delete("/api/v1/projects/{project_id}")
def delete_project(
    project_id: str,
    user: UserModel = Depends(require_current_user),
    db: Session = Depends(get_db),
):
    row = (
        db.query(ProjectVersionModel)
        .filter(ProjectVersionModel.id == project_id, ProjectVersionModel.user_id == user.id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="找不到該雲端專案版本")
    db.delete(row)
    db.commit()
    return {"status": "deleted", "id": project_id}


# --- Phase 5.3: Custom .glb / .gltf 3D Model Library ---

@app.get("/api/v1/models")
def list_custom_models(db: Session = Depends(get_db)):
    rows = db.query(CustomGlbAssetModel).order_by(CustomGlbAssetModel.created_at.desc()).all()
    return {
        "models": [
            {
                "id": m.id,
                "name": m.name,
                "category": m.category,
                "modelUrl": m.file_url,
                "defaultDimensionsCm": {
                    "width": m.width_cm,
                    "depth": m.depth_cm,
                    "height": m.height_cm,
                },
                "defaultPrice": m.default_price,
            }
            for m in rows
        ]
    }


@app.post("/api/v1/models/upload")
async def upload_custom_glb_model(
    request: Request,
    file: UploadFile = File(...),
    name: str = Form(...),
    category: str = Form("living_room"),
    width_cm: float = Form(120.0),
    depth_cm: float = Form(60.0),
    height_cm: float = Form(85.0),
    default_price: int = Form(15000),
    user: Optional[UserModel] = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    orig_name = file.filename or "model.glb"
    ext = os.path.splitext(orig_name)[1].lower()
    if ext not in (".glb", ".gltf"):
        raise HTTPException(status_code=400, detail="僅支援上傳 .glb 或 .gltf 格式的 3D 模型檔案")

    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="上傳的模型檔案為空")

    safe_stem = re.sub(r"[^a-zA-Z0-9_-]", "", os.path.splitext(orig_name)[0])[:32] or "custom"
    model_id = f"glb_{uuid.uuid4().hex[:10]}"
    filename = f"{model_id}_{safe_stem}{ext}"
    file_path = os.path.join(MODELS_UPLOAD_DIR, filename)

    with open(file_path, "wb") as f:
        f.write(content)

    public_base = os.environ.get("PUBLIC_API_BASE_URL", "").strip().rstrip("/")
    if not public_base:
        public_base = str(request.base_url).rstrip("/")
    file_url = f"{public_base}/static/models/{filename}"
    record = CustomGlbAssetModel(
        id=model_id,
        user_id=user.id if user else None,
        name=name.strip() or safe_stem,
        category=category,
        file_url=file_url,
        width_cm=max(20.0, width_cm),
        depth_cm=max(20.0, depth_cm),
        height_cm=max(20.0, height_cm),
        default_price=max(0, default_price),
    )
    db.add(record)
    db.commit()
    db.refresh(record)

    return {
        "status": "success",
        "model": {
            "id": record.id,
            "name": record.name,
            "category": record.category,
            "modelUrl": record.file_url,
            "defaultDimensionsCm": {
                "width": record.width_cm,
                "depth": record.depth_cm,
                "height": record.height_cm,
            },
            "defaultPrice": record.default_price,
        },
    }


# --- Phase 5.4: Designer & Contractor Matching / Inquiry ---

@app.get("/api/v1/designers")
def list_partner_designers(style: str = "default"):
    def sort_key(d: Dict[str, Any]):
        is_style_match = 0 if (style != "default" and style in d["styles"]) else 1
        return (is_style_match, -d["rating"])

    ranked = sorted(PARTNER_DESIGNERS, key=sort_key)
    return {
        "designers": [
            {
                **d,
                "isStyleMatch": style != "default" and style in d["styles"],
            }
            for d in ranked
        ]
    }


@app.post("/api/v1/inquiries")
def submit_designer_inquiry(
    req: DesignerInquiryRequest,
    user: Optional[UserModel] = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    if not req.contact_name.strip() or not req.contact_phone_or_email.strip():
        raise HTTPException(status_code=400, detail="請填寫聯絡人姓名與電話或 Email")

    inquiry = DesignerInquiryModel(
        id=f"inq_{uuid.uuid4().hex[:10]}",
        user_id=user.id if user else None,
        designer_id=req.designer_id,
        designer_name=req.designer_name,
        project_title=req.project_title,
        design_style=req.design_style,
        floor_ping=req.floor_ping,
        estimated_budget=req.estimated_budget,
        contact_name=req.contact_name.strip(),
        contact_phone_or_email=req.contact_phone_or_email.strip(),
        notes=req.notes.strip(),
        status="submitted",
    )
    db.add(inquiry)
    db.commit()
    db.refresh(inquiry)

    return {
        "status": "success",
        "inquiry": {
            "id": inquiry.id,
            "designer_name": inquiry.designer_name,
            "project_title": inquiry.project_title,
            "design_style": inquiry.design_style,
            "floor_ping": inquiry.floor_ping,
            "estimated_budget": inquiry.estimated_budget,
            "status": inquiry.status,
            "created_at": inquiry.created_at.isoformat() if inquiry.created_at else None,
        },
    }


@app.get("/api/v1/inquiries")
def list_inquiries(
    user: Optional[UserModel] = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(DesignerInquiryModel)
    if user:
        query = query.filter(DesignerInquiryModel.user_id == user.id)
    rows = query.order_by(DesignerInquiryModel.created_at.desc()).limit(20).all()
    return {
        "inquiries": [
            {
                "id": r.id,
                "designer_id": r.designer_id,
                "designer_name": r.designer_name,
                "project_title": r.project_title,
                "design_style": r.design_style,
                "floor_ping": r.floor_ping,
                "estimated_budget": r.estimated_budget,
                "contact_name": r.contact_name,
                "notes": r.notes,
                "status": r.status,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ]
    }
