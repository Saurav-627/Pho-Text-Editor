from django.urls import path
from .views import OcrView, CleanupTextView, HealthView

urlpatterns = [
    path('ocr/', OcrView.as_view(), name='ocr'),
    path('ocr', OcrView.as_view(), name='ocr_no_slash'),
    path('cleanup-text/', CleanupTextView.as_view(), name='cleanup_text'),
    path('cleanup-text', CleanupTextView.as_view(), name='cleanup_text_no_slash'),
    path('health/', HealthView.as_view(), name='health'),
]
