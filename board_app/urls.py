from django.urls import path
from django.contrib.auth import views as auth_views
from . import views

urlpatterns = [
    path('', views.dashboard, name='dashboard'),
    path('register/', views.register_view, name='register'),
    path('login/', auth_views.LoginView.as_view(template_name='board_app/login.html'), name='login'),
    path('logout/', views.logout_view, name='logout'),
    path('profile/', views.profile_view, name='profile'),
    path('board/<int:pk>/', views.board_detail, name='board_detail'),
    path('board/<int:pk>/delete/', views.board_delete, name='board_delete'),
    path('api/board/<int:pk>/sync/', views.sync_board_api, name='sync_board_api'),
    path('api/board/<int:pk>/upload-image/', views.upload_board_image, name='upload_board_image'),
]