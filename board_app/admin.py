from django.contrib import admin
from .models import Profile, Board


@admin.register(Profile)
class ProfileAdmin(admin.ModelAdmin):
    list_display = ('user', 'full_name', 'role', 'organization', 'location')
    search_fields = ('user__username', 'full_name', 'role')


@admin.register(Board)
class BoardAdmin(admin.ModelAdmin):
    list_display = ('title', 'owner', 'grid_style', 'elements_count', 'updated_at')
    list_filter = ('grid_style', 'created_at')
    search_fields = ('title', 'owner__username')