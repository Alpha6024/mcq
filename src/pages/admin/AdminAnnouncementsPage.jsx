import { useState, useEffect, useCallback } from 'react';
import {
  Megaphone,
  Upload,
  Trash2,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Image as ImageIcon,
} from 'lucide-react';
import {
  adminFetchAnnouncementsApi,
  adminAddAnnouncementApi,
  adminDeleteAnnouncementApi,
} from '../../api/client.js';
import { formatDateTime } from '../../utils/formatters.js';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';

export default function AdminAnnouncementsPage({
  onAnnouncementsChanged,
  onAdminAuthExpired,
}) {
  const [announcements, setAnnouncements] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedImage, setSelectedImage] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [title, setTitle] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);

  const loadAnnouncements = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await adminFetchAnnouncementsApi();
      setAnnouncements(res.announcements || []);
    } catch (err) {
      if (err?.status === 401 || err?.status === 403) {
        onAdminAuthExpired?.();
        return;
      }
      setError(err?.message || 'Failed to load announcements.');
    } finally {
      setIsLoading(false);
    }
  }, [onAdminAuthExpired]);

  useEffect(() => {
    loadAnnouncements();
  }, [loadAnnouncements]);

  useEffect(() => {
    if (!selectedImage) {
      setPreviewUrl('');
      return undefined;
    }
    const url = URL.createObjectURL(selectedImage);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedImage]);

  const handleUpload = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    if (!selectedImage) {
      setError('Please select a rectangular banner image (PNG, JPG, WEBP, GIF).');
      return;
    }

    setIsUploading(true);
    try {
      await adminAddAnnouncementApi(selectedImage, {
        title: title.trim(),
        linkUrl: linkUrl.trim(),
      });
      setSelectedImage(null);
      setTitle('');
      setLinkUrl('');
      setSuccessMsg('Announcement banner uploaded to ImgBB and published to Dashboard.');
      await loadAnnouncements();
      await onAnnouncementsChanged?.();
    } catch (err) {
      if (err?.status === 401 || err?.status === 403) {
        onAdminAuthExpired?.();
        return;
      }
      setError(err?.message || 'Failed to upload announcement image.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    setDeleteTarget(null);
    setError('');
    setSuccessMsg('');
    try {
      await adminDeleteAnnouncementApi(id);
      setSuccessMsg('Announcement banner removed.');
      await loadAnnouncements();
      await onAnnouncementsChanged?.();
    } catch (err) {
      if (err?.status === 401 || err?.status === 403) {
        onAdminAuthExpired?.();
        return;
      }
      setError(err?.message || 'Failed to delete announcement.');
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
        <div className="flex items-start gap-2.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <Megaphone className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Announcement Banners (ImgBB Cloud)
            </h2>
            <p className="text-xs text-slate-500 sm:text-sm">
              Upload 16:9 widescreen banner images displayed at the top of the user Dashboard (e.g. 1280×720 or 1920×1080). Multiple banners auto-advance every 3 seconds.
            </p>
          </div>
        </div>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        <form onSubmit={handleUpload} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 sm:text-sm">
                Caption / Title (optional)
              </label>
              <input
                type="text"
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. New Java Mock Series Live!"
                className="min-h-[42px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 sm:text-sm">
                Click Link URL (optional)
              </label>
              <input
                type="url"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder="https://example.com"
                className="min-h-[42px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <label className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-100">
              <ImageIcon className="h-4 w-4" />
              <span>{selectedImage ? selectedImage.name : 'Choose Banner Image'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="sr-only"
                onChange={(e) => setSelectedImage(e.target.files?.[0] || null)}
              />
            </label>

            <button
              type="submit"
              disabled={!selectedImage || isUploading}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:bg-slate-300"
            >
              {isUploading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Uploading to ImgBB...</span>
                </>
              ) : (
                <>
                  <Upload className="h-4 w-4" />
                  <span>Publish Announcement</span>
                </>
              )}
            </button>
          </div>

          {previewUrl && (
            <div className="max-w-xl overflow-hidden rounded-2xl border border-slate-200">
              <img
                src={previewUrl}
                alt="Banner preview"
                className="aspect-video w-full object-cover"
              />
            </div>
          )}
        </form>
      </section>

      {/* Active Announcements */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
        <h3 className="text-base font-bold text-slate-900">
          Published Banners ({announcements.length})
        </h3>

        {isLoading ? (
          <div className="py-8 text-center text-sm text-slate-500">
            <Loader2 className="mx-auto h-6 w-6 animate-spin text-indigo-600" />
          </div>
        ) : announcements.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">
            No announcements published yet.
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            {announcements.map((item) => (
              <article
                key={item.id}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50/50"
              >
                <img
                  src={item.imageUrl}
                  alt={item.title || 'Announcement'}
                  className="aspect-video w-full object-cover"
                />
                <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 sm:px-4">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">
                      {item.title || 'Untitled Banner'}
                    </p>
                    <p className="text-xs text-slate-500">
                      Uploaded {formatDateTime(item.createdAt)} by {item.uploadedBy}
                    </p>
                    {item.linkUrl && (
                      <a
                        href={item.linkUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-0.5 inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline"
                      >
                        <ExternalLink className="h-3 w-3" />
                        <span className="truncate max-w-xs">{item.linkUrl}</span>
                      </a>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setDeleteTarget(item)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-4 w-4" />
                    <span>Delete</span>
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Announcement?"
        message="This banner image will immediately disappear from all users' dashboards."
        confirmLabel="Delete Banner"
        variant="danger"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
